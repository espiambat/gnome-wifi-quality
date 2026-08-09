import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';
import Clutter from 'gi://Clutter';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const UUID = 'gnome-wifi-quality@espiambat';
const RSSI_REFRESH_SECONDS = 15;
const SPEED_REFRESH_SECONDS = 5 * 60;
const SPEED_TEST_URL = 'https://speed.cloudflare.com/__down?bytes=5000000';
const SPEED_TEST_MAX_SECONDS = 30;
const NMCLI = '/usr/sbin/nmcli';
const IW = '/usr/sbin/iw';
const LOG_FILE = `${GLib.get_user_state_dir()}/gnome-wifi-quality.log`;

function diagnostic(event, details = {}) {
    const timestamp = GLib.DateTime.new_now_utc().format('%Y-%m-%dT%H:%M:%SZ');
    const line = `${timestamp} ${UUID}: ${event} ${JSON.stringify(details)}`;
    console.log(line);
    try {
        const file = Gio.File.new_for_path(LOG_FILE);
        const stream = file.append_to(Gio.FileCreateFlags.NONE, null);
        stream.write_all(`${line}\n`, null);
        stream.close(null);
    } catch (error) {
        console.error(`${UUID}: could not write diagnostic log: ${error.message}`);
    }
}


function qualityForRssi(rssi) {
    if (rssi >= -50)
        return {name: 'Excelente', icon: 'network-wireless-signal-excellent-symbolic'};
    if (rssi >= -60)
        return {name: 'Buena', icon: 'network-wireless-signal-good-symbolic'};
    if (rssi >= -70)
        return {name: 'Regular', icon: 'network-wireless-signal-ok-symbolic'};
    if (rssi >= -80)
        return {name: 'Debil', icon: 'network-wireless-signal-weak-symbolic'};
    return {name: 'Muy debil', icon: 'network-wireless-signal-none-symbolic'};
}

function nowText() {
    return GLib.DateTime.new_now_local().format('%H:%M:%S');
}

function mbpsFromMegabytesPerSecond(value) {
    return value * 8;
}

const WifiQualityIndicator = GObject.registerClass(
class WifiQualityIndicator extends PanelMenu.Button {
    _init() {
        super._init(0.0, 'Wi-Fi Quality', false);
        diagnostic("indicator.initialized");

        this._enabled = true;
        this._refreshInProgress = false;
        this._speedInProgress = false;
        this._rssiTimerId = 0;
        this._speedTimerId = 0;
        this._runningProcesses = new Set();
        this._lastConnection = undefined;
        this._state = {
            interface: null,
            ssid: null,
            rssi: null,
            rssiAt: null,
            speedMBps: null,
            speedAt: null,
            speedError: null,
            error: null,
        };

        const box = new St.BoxLayout({style_class: 'panel-status-menu-box'});
        this._icon = new St.Icon({
            icon_name: 'network-wireless-signal-none-symbolic',
            style_class: 'system-status-icon',
        });
        this._label = new St.Label({
            text: '-- dBm',
            y_align: Clutter.ActorAlign.CENTER,
        });
        box.add_child(this._icon);
        box.add_child(this._label);
        this.add_child(box);

        this._ssidItem = this._addInfoItem('Red: comprobando...');
        this._signalItem = this._addInfoItem('Senal: no disponible');
        this._speedItem = this._addInfoItem('Velocidad: pendiente');
        this._statusItem = this._addInfoItem('Actualizando...');
        this.menu.connect('open-state-changed', (_menu, open) => {
            if (open)
                this.refreshSignal();
        });
    }

    _addInfoItem(text) {
        const item = new PopupMenu.PopupMenuItem(text, {
            reactive: false,
            can_focus: false,
        });
        this.menu.addMenuItem(item);
        return item;
    }

    start() {
        diagnostic("extension.started", {rssiRefreshSeconds: RSSI_REFRESH_SECONDS, speedRefreshSeconds: SPEED_REFRESH_SECONDS});
        this.refreshSignal();
        this._rssiTimerId = GLib.timeout_add_seconds(
            GLib.PRIORITY_DEFAULT,
            RSSI_REFRESH_SECONDS,
            () => {
                this.refreshSignal();
                return GLib.SOURCE_CONTINUE;
            });
        this._speedTimerId = GLib.timeout_add_seconds(
            GLib.PRIORITY_DEFAULT,
            SPEED_REFRESH_SECONDS,
            () => {
                this.measureSpeed();
                return GLib.SOURCE_CONTINUE;
            });
        this.measureSpeed();
    }

    async _run(command) {
        const process = Gio.Subprocess.new(
            command,
            Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
        this._runningProcesses.add(process);
        try {
            return await new Promise((resolve, reject) => {
                process.communicate_utf8_async(null, null, (subprocess, result) => {
                    try {
                        const [, stdout, stderr] = subprocess.communicate_utf8_finish(result);
                        if (!subprocess.get_successful())
                            throw new Error((stderr || "El comando de red fallo").trim());
                        resolve(stdout.trim());
                    } catch (error) {
                        reject(error);
                    }
                });
            });
        } finally {
            this._runningProcesses.delete(process);
        }
    }

    async _activeWifiInterface() {
        const output = await this._run([NMCLI, '-t', '-f', 'DEVICE,TYPE,STATE', 'device']);
        for (const line of output.split('\n')) {
            const [device, type, state] = line.split(':');
            if (type === 'wifi' && state === 'connected')
                return device;
        }
        return null;
    }

    _recordConnection(device, ssid) {
        const connection = device ? `${device}:${ssid || ''}` : null;
        if (connection === this._lastConnection)
            return;

        this._lastConnection = connection;
        diagnostic('wifi.connection.changed', device
            ? {state: 'connected', interface: device}
            : {state: 'disconnected'});
    }

    _ssidFromLinkOutput(output) {
        const ssid = output.match(/^\s*SSID:\s*(.+)$/m);
        return ssid ? ssid[1].trim() : null;
    }

    async refreshSignal() {
        if (!this._enabled || this._refreshInProgress)
            return;
        this._refreshInProgress = true;

        try {
            const device = await this._activeWifiInterface();
            if (!device) {
                this._recordConnection(null, null);
                this._state = {...this._state, interface: null, ssid: null, rssi: null, error: null};
                this._render();
                return;
            }

            const output = await this._run([IW, 'dev', device, 'link']);
            const match = output.match(/signal:\s*(-?\d+(?:\.\d+)?)\s*dBm/i);
            if (!match)
                throw new Error('No fue posible obtener RSSI en dBm');

            const ssid = this._ssidFromLinkOutput(output);
            this._recordConnection(device, ssid);
            this._state = {
                ...this._state,
                interface: device,
                ssid,
                rssi: Number.parseFloat(match[1]),
                rssiAt: nowText(),
                error: null,
            };
        } catch (error) {
            this._state = {...this._state, rssi: null, error: error.message};
            diagnostic('wifi.signal.failed', {message: error.message});
        } finally {
            this._refreshInProgress = false;
            if (this._enabled)
                this._render();
        }
    }

    async measureSpeed() {
        if (!this._enabled || this._speedInProgress)
            return;
        this._speedInProgress = true;
        try {
            const device = await this._activeWifiInterface();
            if (!device) {
                this._recordConnection(null, null);
                this._state = {...this._state, speedMBps: null, speedAt: null, speedError: 'Sin conexion Wi-Fi'};
                return;
            }

            const output = await this._run([
                'curl', '--silent', '--show-error', '--location',
                '--connect-timeout', '10', '--max-time', String(SPEED_TEST_MAX_SECONDS),
                '--output', '/dev/null', '--write-out', '%{size_download}:%{time_total}',
                SPEED_TEST_URL,
            ]);
            const [bytesText, secondsText] = output.split(':');
            const bytes = Number.parseFloat(bytesText);
            const seconds = Number.parseFloat(secondsText);
            if (!Number.isFinite(bytes) || !Number.isFinite(seconds) || bytes <= 0 || seconds <= 0)
                throw new Error('Resultado de velocidad no valido');

            this._state = {
                ...this._state,
                speedMBps: bytes / seconds / 1_000_000,
                speedAt: nowText(),
                speedError: null,
            };
            diagnostic('speed.measurement.completed', {
                mbps: Number(mbpsFromMegabytesPerSecond(this._state.speedMBps).toFixed(1)),
                durationSeconds: Number(seconds.toFixed(3)),
            });
        } catch (error) {
            this._state = {...this._state, speedError: error.message};
            diagnostic('speed.measurement.failed', {message: error.message});
        } finally {
            this._speedInProgress = false;
            if (this._enabled)
                this._render();
        }
    }

    _render() {
        const {interface: device, ssid, rssi, rssiAt, speedMBps, speedAt, speedError, error} = this._state;
        if (rssi === null) {
            this._label.text = '-- dBm';
            this._icon.icon_name = 'network-wireless-signal-none-symbolic';
            this._ssidItem.label.text = 'Red: sin conexion Wi-Fi';
            this._signalItem.label.text = 'Senal: no disponible';
            this._statusItem.label.text = error ? `Estado: ${error}` : 'Estado: sin conexion';
        } else {
            const quality = qualityForRssi(rssi);
            this._label.text = `${Math.round(rssi)} dBm`;
            this._icon.icon_name = quality.icon;
            this._ssidItem.label.text = `Red: ${ssid || 'desconocida'} (${device})`;
            this._signalItem.label.text = `Senal: ${rssi.toFixed(1)} dBm, ${quality.name} (${rssiAt})`;
            this._statusItem.label.text = 'Estado: conectado';
        }

        if (speedMBps === null) {
            this._speedItem.label.text = speedError ? `Velocidad: ${speedError}` : 'Velocidad: pendiente';
        } else {
            const mbps = mbpsFromMegabytesPerSecond(speedMBps);
            this._speedItem.label.text = `Velocidad: ${speedMBps.toFixed(2)} MB/s (${mbps.toFixed(1)} Mbps) (${speedAt})`;
        }
    }

    destroy() {
        diagnostic('extension.stopped');
        this._enabled = false;
        if (this._rssiTimerId)
            GLib.Source.remove(this._rssiTimerId);
        if (this._speedTimerId)
            GLib.Source.remove(this._speedTimerId);
        for (const process of this._runningProcesses)
            process.force_exit();
        this._runningProcesses.clear();
        super.destroy();
    }
});

export default class WifiQualityExtension extends Extension {
    enable() {
        this._indicator = new WifiQualityIndicator();
        Main.panel.addToStatusArea(UUID, this._indicator, 1, 'right');
        this._indicator.start();
    }

    disable() {
        this._indicator?.destroy();
        this._indicator = null;
    }
}

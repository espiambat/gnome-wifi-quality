# GNOME Wi-Fi Quality

GNOME Shell extension for Fedora Workstation that displays the current Wi-Fi RSSI as a precise dBm value plus a signal-bars icon. Its menu reports the connected network and an Internet download estimate measured every five minutes.

## What it measures

- **Signal:** direct RSSI from `iw`, updated every 15 seconds. The panel shows the numeric dBm value and a matching graphical icon.
- **Performance:** a bounded 5 MB HTTPS download through `curl`, at startup and then every five minutes. The menu shows MB/s and Mbps (`1 MB/s = 8 Mbps`).

The download measurement is a point-in-time estimate to the test endpoint. It is not the contracted speed and does not independently measure latency, packet loss, or Wi-Fi link capacity.

## Requirements

- Fedora Workstation with GNOME Shell 49
- NetworkManager (`nmcli`), `iw`, and `curl`

## Install locally

```bash
./install-local.sh
gnome-extensions enable gnome-wifi-quality@espiambat
```

On Wayland, log out and back in after the first installation or after updating the extension.

## Package

```bash
./package-extension.sh
```

## Remove

```bash
./uninstall-local.sh
```

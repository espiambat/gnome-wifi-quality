# Plan de Construccion: GNOME Wi-Fi Quality

## Objetivo

Crear una extension de GNOME Shell para Fedora Workstation que muestre en la barra superior la intensidad actual de la conexion Wi-Fi en dBm, se actualice periodicamente y exponga detalles utiles en su menu.

La lectura en dBm sera el indicador principal de calidad de senal. No se debe confundir con velocidad de Internet: mide la potencia de la senal recibida entre el equipo y el punto de acceso.

## Alcance inicial

- Indicador permanente en la barra superior cuando haya una conexion Wi-Fi activa.
- Valor actual de RSSI en dBm, por ejemplo `-58 dBm`.
- Actualizacion frecuente con intervalo configurable, inicialmente 15 segundos.
- Clasificacion visual de la senal: excelente, buena, regular, debil o sin conexion.
- Menu con SSID, interfaz Wi-Fi, valor en dBm, porcentaje aproximado y hora de la ultima lectura.
- Estados claros para Wi-Fi desconectado, informacion no disponible y error de lectura.
- Scripts para instalar, desinstalar y empaquetar la extension, siguiendo el proyecto `gnome-keep-awake`.

## Decisiones Tecnicas

- Plataforma: GNOME Shell 49, GJS y formato ES module de GNOME Shell 45+.
- Identificador propuesto: `gnome-wifi-quality@espiambat`.
- Fuente de datos primaria: `nmcli` de NetworkManager, consultado de forma asincrona desde GJS.
- Dato esperado: intensidad de la conexion Wi-Fi activa, convertida o normalizada a dBm cuando NetworkManager lo exponga como porcentaje.
- Fuente alternativa a evaluar durante la implementacion: `iw dev <interfaz> link`, que puede devolver directamente el valor de senal en dBm. La extension debe preferir el dato directo y degradar con claridad si no esta disponible.
- La primera version incluira una prueba de descarga limitada cada 5 minutos; la latencia, perdida de paquetes y capacidad local del enlace se mediran en una fase posterior.

## Etapas

1. Base del proyecto
   - Crear `metadata.json`, `extension.js`, `stylesheet.css`, README y scripts de ciclo de vida.
   - Definir la ubicacion y el formato compacto del indicador en la barra superior.

2. Servicio de lectura Wi-Fi
   - Detectar la conexion Wi-Fi activa y su interfaz.
   - Ejecutar la consulta de senal sin bloquear GNOME Shell.
   - Parsear y validar el RSSI, SSID y datos auxiliares.
   - Implementar limites de tiempo y manejo de comandos ausentes o resultados incompletos.

3. Indicador y menu
   - Mostrar el RSSI actual en dBm y un icono que refleje el rango de calidad.
   - Construir el menu de detalles y los estados sin conexion/error.
   - Actualizar automaticamente cada 15 segundos y al abrir el menu.

4. Preferencias
   - Incorporar una pagina de preferencias para cambiar intervalo, activar/desactivar texto en la barra y elegir si se muestra porcentaje aproximado.
   - Persistir estas opciones con GSettings y aplicar los cambios sin reiniciar la extension.

5. Validacion y distribucion
   - Probar con Wi-Fi conectado, desconectado, itinerancia entre puntos de acceso y suspension/reanudacion.
   - Verificar que no queden temporizadores ni procesos pendientes al deshabilitar la extension.
   - Preparar el paquete `.shell-extension.zip` y, despues de validar la extension, el RPM opcional.

## Rangos Propuestos

| RSSI | Estado |
| --- | --- |
| >= -50 dBm | Excelente |
| -51 a -60 dBm | Buena |
| -61 a -70 dBm | Regular |
| -71 a -80 dBm | Debil |
| < -80 dBm | Muy debil |

Los rangos se presentaran como orientativos: interferencia, distancia, banda y capacidad del punto de acceso tambien afectan la experiencia real.

## Criterios de Aceptacion de la Primera Version

- El panel refleja una lectura de senal nueva al menos cada 15 segundos mientras hay Wi-Fi.
- El valor mostrado corresponde a la interfaz Wi-Fi conectada y se expresa en dBm cuando el sistema lo proporciona.
- La interfaz de GNOME no se bloquea durante las consultas.
- Deshabilitar la extension elimina el temporizador y el indicador sin dejar errores en el registro de GNOME Shell.
- Cuando no hay Wi-Fi, el usuario ve un estado explicito en lugar de un valor obsoleto.

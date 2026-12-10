---
titulo: alarma-ya, un botón de pánico que hace sonar una sirena desde el teléfono
desc: Un ESP32 suscrito por MQTT con TLS activa una sirena de 130 dB cuando se toca un botón en el teléfono o en una página web estática, sin backend propio.
estado: produccion
contexto: personal
fecha: 2026-07
st:
  - C++
  - Arduino
  - ESP32
  - MQTT
  - HiveMQ Cloud
  - JavaScript
  - Wokwi
kw:
  - IoT
  - domótica
  - seguridad del hogar
  - publicación/suscripción
  - TLS
repo: https://github.com/MrT-coder/alarma-ya
destacado: false
borrador: false
---

Construí un botón de pánico que hoy usa mi familia en casa: un toque en el teléfono publica un mensaje MQTT, un ESP32 montado en la pared lo recibe y un relé cierra el circuito de una sirena de 12 V y 130 dB.

El código es público en [github.com/MrT-coder/alarma-ya](https://github.com/MrT-coder/alarma-ya).

![Flujo de alarma-ya: el teléfono o la página web envía un mensaje MQTT «ON» al ESP32 en la pared, que activa un relé y hace sonar una sirena de 130 dB](/media/alarma-ya-idea.webp "La idea completa: un toque, un mensaje y la sirena.")

## Un broker en lugar de un backend

No escribí servidor propio. La página web, un atajo de Android y el ESP32 comparten un único tópico en HiveMQ Cloud, y el broker es lo único que autentica. Agregar una forma nueva de activar la alarma es agregar un cliente, no desplegar código.

![Arquitectura de alarma-ya: el panel web por wss en el puerto 8884 y el atajo del teléfono por ssl en el puerto 8883 publican ON y OFF con una credencial de solo publicación en el tópico alarma-ya/comando de HiveMQ Cloud; el ESP32 se suscribe por ssl en el puerto 8883 con una credencial de solo suscripción, valida el certificado, sincroniza el reloj por NTP, apaga la sirena sola a los dos minutos y activa el relé que enciende la sirena de 130 dB](/media/alarma-ya-arquitectura.webp "Publicadores, broker y suscriptor: cada lado con su propia credencial.")

## Dos credenciales con permisos opuestos

Creé una credencial de solo suscripción para el dispositivo y otra de solo publicación para los disparadores. Si se filtra la del dispositivo, nadie puede hacer sonar la sirena; si se filtra la de disparo, nadie puede leer nada. El panel web no lleva credenciales incrustadas: las pide en el momento de usarlo.

## Validación del certificado del broker

El ESP32 verifica el certificado de HiveMQ contra las autoridades raíz del núcleo. Sin eso, cualquiera que desvíe el tráfico podría leer las credenciales y decidir qué órdenes escucha la sirena. Como la validación necesita un reloj real, el firmware sincroniza la hora por NTP antes del primer handshake.

## Tres protecciones en el dispositivo

La sirena se apaga sola a los dos minutos, aunque se caigan el WiFi y el broker. El `OFF` se obedece siempre. Un `ON` que llega en los tres segundos posteriores a suscribirse se descarta, porque podría ser un mensaje retenido que el broker reenvía.

## Polaridad del relé medida, no supuesta

Escribí un firmware de prueba de banco que solo alterna el pin del relé. Así comprobé que el módulo se activa en nivel BAJO, mientras que el relé de Wokwi se activa en ALTO. Además agregué un pull-up de 10 kΩ, porque el pin flota durante el arranque.

## Un LED que no miente

Moví el patrón del LED de estado a un temporizador por hardware. Mientras lo pintaba desde `loop()`, el escaneo de WiFi lo bloqueaba unos nueve segundos y una placa sin red mostraba luz fija, que es la señal de que la sirena está sonando.

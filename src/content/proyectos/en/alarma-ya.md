---
titulo: alarma-ya, a panic button that sounds a siren from the phone
desc: An ESP32 subscribed over MQTT with TLS fires a 130 dB siren when a button is tapped on the phone or on a static web page, with no backend of its own.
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
  - home automation
  - home security
  - publish/subscribe
  - TLS
repo: https://github.com/MrT-coder/alarma-ya
destacado: false
borrador: false
---

I built a panic button that my family uses at home today: one tap on the phone publishes an MQTT message, an ESP32 mounted on the wall receives it, and a relay closes the circuit of a 12 V, 130 dB siren.

The code is public at [github.com/MrT-coder/alarma-ya](https://github.com/MrT-coder/alarma-ya).

![alarma-ya flow: the phone or the web page sends an MQTT "ON" message to the ESP32 on the wall, which switches a relay and sounds a 130 dB siren](/media/alarma-ya-idea-en.webp "The whole idea: one tap, one message, the siren.")

## A broker instead of a backend

I wrote no server of my own. The web page, an Android shortcut and the ESP32 share a single topic on HiveMQ Cloud, and the broker is the only thing that authenticates. Adding a new way to trigger the alarm means adding a client, not deploying code.

![alarma-ya architecture: the web panel over wss on port 8884 and the phone shortcut over ssl on port 8883 publish ON and OFF with a publish-only credential to the alarma-ya/comando topic on HiveMQ Cloud; the ESP32 subscribes over ssl on port 8883 with a subscribe-only credential, validates the certificate, syncs its clock over NTP, shuts the siren off by itself after two minutes and switches the relay that powers the 130 dB siren](/media/alarma-ya-arquitectura-en.webp "Publishers, broker and subscriber: each side with its own credential.")

## Two credentials with opposite permissions

I created a subscribe-only credential for the device and a publish-only one for the triggers. If the device credential leaks, nobody can sound the siren; if the trigger credential leaks, nobody can read anything. The web panel ships with no embedded credentials: it asks for them at the moment of use.

## Validating the broker's certificate

The ESP32 checks HiveMQ's certificate against the root authorities bundled with the core. Without that, anyone able to divert the traffic could read the credentials and decide which commands the siren hears. Since validation needs a real clock, the firmware syncs time over NTP before its first handshake.

## Three safeguards on the device

The siren shuts itself off after two minutes, even if the WiFi and the broker go down. `OFF` is always obeyed. An `ON` arriving within three seconds of subscribing is dropped, because it could be a retained message replayed by the broker.

## Relay polarity measured, not assumed

I wrote a bench-test firmware that only toggles the relay pin. That is how I confirmed the module is active LOW, while the Wokwi relay is active HIGH. I also added a 10 kΩ pull-up, because the pin floats during boot.

## A status LED that does not lie

I moved the status LED pattern to a hardware timer. While it was painted from `loop()`, the WiFi scan blocked it for about nine seconds, and a board with no network showed a steady light, which is the signal that the siren is sounding.

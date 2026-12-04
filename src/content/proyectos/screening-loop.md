---
titulo: Screening Loop, seguimiento de un tamizaje positivo hasta el cierre documentado
desc: Prototipo del Future Health Digital Innovation Challenge que convierte cada resultado positivo de tamizaje de cáncer colorrectal en un caso FHIR con responsable, fecha límite y cierre con evidencia.
estado: prueba-de-concepto
area: salud
organizacion: Future Health Digital Innovation Challenge 2026
fecha: 2026-11
st:
  - Java
  - Spring Boot
  - HAPI FHIR
  - PostgreSQL
  - JavaScript
  - Docker
  - Groq API
kw:
  - HL7 FHIR
  - tamizaje de cáncer colorrectal
  - coordinación de cuidados
  - trazabilidad
  - datos sintéticos
  - bilingüe
  - hackatón
repo: https://github.com/MrT-coder/screening-loop
destacado: false
borrador: false
---

Construí un prototipo para el reto 05, «Closing the Screening-to-Care Loop», del Future Health Digital Innovation Challenge, una iniciativa de Abu Dhabi organizada en Hack2skill. El reto pide que un resultado anormal de tamizaje no se emita y se olvide. Elegí el tamizaje de cáncer colorrectal: un FIT positivo abre un caso que se sigue hasta cerrarse con evidencia o con una decisión humana registrada. Lo hice entre el 11 y el 19 de noviembre de 2026. Todos los datos son sintéticos y no es un dispositivo médico.

![Panel del coordinador con casos totales, vencidos, derivaciones rechazadas y casos por etapa](/media/screening-loop-panel.webp "El panel del coordinador, con datos sintéticos de Synthea.")

## Un caso es una Task de FHIR

Cada caso es una `Task` de FHIR R4 sobre un servidor HAPI FHIR con PostgreSQL. Una política de transiciones decide qué etapa puede seguir a cuál, con bloqueo optimista para que dos personas no avancen el mismo caso a la vez. Cada transición escribe un `Provenance` en la misma transacción FHIR y cada lectura deja un `AuditEvent`. Así, el historial del caso sale del propio modelo de datos y no de una tabla aparte que pueda desincronizarse.

## El software nunca cierra un caso solo

Cada etapa tiene responsable y fecha límite, y el panel muestra los casos vencidos, las derivaciones rechazadas y los casos sin asignar. Un caso solo se cierra con evidencia o con la decisión de un coordinador y un motivo codificado: el paciente rechazó, no se le pudo contactar, se mudó o recibe atención en otro lugar. Los permisos de coordinador, clínico, invitado y paciente se deciden en el backend.

## Un chat de pacientes de dominio cerrado

Tras una verificación de identidad simulada, el paciente solo puede preguntar por el estado de su caso, sus medicamentos y sus exámenes. Las respuestas salen de plantillas en inglés y en español y no dan consejo médico. Un reescritor opcional con Groq solo recibe plantillas con marcadores opacos, nunca datos del paciente, y viene apagado por defecto.

![Chat del paciente con las preguntas permitidas: estado del caso, medicamentos y exámenes](/media/screening-loop-chat.webp "El chat del paciente, tras la verificación de identidad simulada.")

## Datos sintéticos y simulación

Los pacientes vienen de Synthea. Las derivaciones, responsables, plazos y cierres los simula el propio código, que genera 33 casos de demostración. Las pruebas automatizadas y una regla de Checkstyle corren en cada build. El frontend, hecho con HTML, CSS y JavaScript sin paso de construcción, pasó una revisión de accesibilidad WCAG 2.2 AA con axe-core.

## Pendiente

El registro civil, la prueba de vida facial y los canales de notificación son simulados, y no hay validación clínica. El resultado del reto aún no se publica.

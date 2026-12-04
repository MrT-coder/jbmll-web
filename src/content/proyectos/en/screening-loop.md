---
titulo: Screening Loop, following a positive screening result to documented closure
desc: Prototype for the Future Health Digital Innovation Challenge that turns every positive colorectal cancer screening result into a FHIR case with an owner, a due date and closure backed by evidence.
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
  - colorectal cancer screening
  - care coordination
  - traceability
  - synthetic data
  - bilingual
  - hackathon
repo: https://github.com/MrT-coder/screening-loop
destacado: false
borrador: false
---

I built a prototype for Challenge 05, "Closing the Screening-to-Care Loop", of the Future Health Digital Innovation Challenge, an Abu Dhabi initiative run on Hack2skill. The challenge asks that an abnormal screening result is not issued and then forgotten. I chose colorectal cancer screening: a positive FIT result opens a case that is followed until it closes with evidence or with a recorded human decision. I built it between 11 and 19 November 2026. All data is synthetic and it is not a medical device.

![Coordinator dashboard with total, overdue, rejected-referral and per-stage case counts](/media/screening-loop-panel.webp "The coordinator dashboard, with synthetic Synthea data.")

## A case is a FHIR Task

Each case is a FHIR R4 `Task` on a HAPI FHIR server backed by PostgreSQL. A transition policy decides which stage may follow which, with optimistic locking so two people cannot advance the same case at once. Every transition writes a `Provenance` in the same FHIR transaction and every read leaves an `AuditEvent`. The case history therefore comes from the data model itself, not from a separate table that can drift out of sync.

## The software never closes a case on its own

Every stage has an owner and a due date, and the dashboard shows overdue cases, rejected referrals and unassigned cases. A case closes only with evidence or with a coordinator's decision and a coded reason: the patient declined, could not be reached, relocated or receives care elsewhere. Coordinator, clinician, guest and patient permissions are decided in the backend.

## A closed-domain patient chat

After a simulated identity check, the patient can only ask about their case status, medications and exams. Replies come from templates in English and Spanish and give no medical advice. An optional Groq rewriter only receives templates with opaque placeholders, never patient data, and is off by default.

![Patient chat with the allowed questions: case status, medications and exams](/media/screening-loop-chat.webp "The patient chat, after the simulated identity check.")

## Synthetic data and simulation

Patients come from Synthea. Referrals, owners, deadlines and closures are simulated by the code itself, which generates 33 demo cases. The automated tests and a Checkstyle rule run on every build. The frontend, plain HTML, CSS and JavaScript with no build step, passed a WCAG 2.2 AA accessibility review with axe-core.

## Pending

The civil registry, the facial liveness check and the notification channels are simulated, and there is no clinical validation. The challenge result has not been published yet.

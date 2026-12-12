---
titulo: OpenMRS
desc: Open-source medical record platform.
area: salud
rol: new contributor
url: https://openmrs.org
proyectos:
  - lab-orders-fhir
borrador: false
---

I report the bugs I find while integrating with it, and I check other people's
reports with tests on the community forum. This is what I've done so far:

- **Proof of concept:** [I presented on Talk](https://talk.openmrs.org/t/50746)
  how O3 lab orders become signed FHIR R4 orders that an unmodified OpenELIS
  Global can import.
- **Documentation:** I added the user lockout section for version 2.9.0+ to the
  wiki, checked against the openmrs-core code
  ([thread](https://talk.openmrs.org/t/50674)).
- **Reports:** the SNOMED CT URL with a trailing slash in the content package
  ([O3-6448](https://openmrs.atlassian.net/browse/O3-6448)) and the SDK 6.9.0
  setup failure, since fixed by the project
  ([thread](https://talk.openmrs.org/t/50446)).
- **Analysis:** why the similar-patient search stopped honoring the birth-year
  range ([thread](https://talk.openmrs.org/t/50713)).

My community profile: [talk.openmrs.org/u/josuebmll](https://talk.openmrs.org/u/josuebmll)

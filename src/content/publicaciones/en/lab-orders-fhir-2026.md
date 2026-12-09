---
titulo: >-
  Signed, Patient-Carried Laboratory Orders with HL7 FHIR and LOINC: A Proof of
  Concept and Evaluation on Synthetic Data for Private Practice in Ecuador
autores:
  - Morales Llanganate, J. B.
anio: 2026
tipo: preprint
venue: Zenodo
doi: 10.5281/zenodo.25024100
url: https://zenodo.org/records/25024101
proyecto: lab-orders-fhir
kw:
  - HL7 FHIR
  - LOINC
  - electronic signature
  - SMART Health Links
  - OpenELIS
  - synthetic data
---

In private practice in Ecuador, laboratory orders usually travel on paper and the laboratory re-types each test into its own system. I found no published technical description of a digital exchange of such orders between independent clinics and laboratories in the country. I built a proof of concept in which a doctor issues an order as an HL7 FHIR R4 document with LOINC test codes, signed with XAdES and PAdES, and gives the patient a SMART Health Link as a QR code. The laboratory's receiver verifies the signature and writes the order to a FHIR store that an unmodified OpenELIS Global imports. On synthetic data, the signed document had no FHIR R4 validation errors, 27 of 30 clinic tests were orderable with reviewed LOINC mappings, and all 9 alterations of signed content were refused. Importing an order of 20 tests took 10 to 11 inputs instead of 31. A doctor without a certificate obtained a signed order in a median of 81 s. The main limits are that no real doctors or laboratories took part, that default OpenELIS imports only 4 of 27 tests, that an order wholly re-signed by a stranger still verifies, and that the legal status of the signature is open.

The paper is published in English and Spanish on [Zenodo](https://doi.org/10.5281/zenodo.25024100).

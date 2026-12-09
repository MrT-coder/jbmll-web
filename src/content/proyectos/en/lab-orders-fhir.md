---
titulo: lab-orders-fhir, signed lab orders the patient carries as a QR code
desc: Prototype of an idea in which a doctor issues a lab order as a signed HL7 FHIR R4 document, the patient carries it as a QR code and any laboratory verifies it and imports it into an unmodified OpenELIS.
estado: prueba-de-concepto
contexto: personal
area: salud
fecha: 2026-11
st:
  - Java
  - Spring Boot
  - HAPI FHIR
  - PostgreSQL
  - Testcontainers
  - Docker
  - Nuxt
  - Vue.js
  - TypeScript
  - Tailwind CSS
  - Vitest
kw:
  - HL7 FHIR
  - LOINC
  - SMART Health Links
  - electronic signature
  - OpenMRS
  - OpenELIS
  - laboratory interoperability
  - synthetic data
  - open science
repo: https://github.com/MrT-coder/lab-orders-fhir-public
destacado: false
borrador: false
---

In private practice in Ecuador, a lab order usually travels on paper and the laboratory types every test again into its own system. I found no published technical description of a digital exchange of orders between independent clinics and laboratories in the country. I built the prototype of an idea to change that: the doctor issues a signed order, the patient carries it as a QR code and chooses the laboratory, and that laboratory verifies the order and imports it without transcribing it.

I tested it on synthetic data and published the design and the evaluation in a [paper with a DOI](https://doi.org/10.5281/zenodo.25024100), in English and Spanish. The code lives in two repositories: the [service and lab receiver](https://github.com/MrT-coder/lab-orders-fhir-public) and the [doctor's web app](https://github.com/MrT-coder/lab-orders-fhir-web-public).

## Three parties, none of them modified

The clinic, the patient and the laboratory take part. The clinic can use OpenMRS as its medical record, and the laboratory uses OpenELIS Global as its information system. Neither is modified: OpenMRS sends its orders to the service to be signed, and OpenELIS imports them from a FHIR server it polls. The service follows a hexagonal architecture: signing, the certificate provider and the lab's FHIR server each sit behind a port, so changing provider means writing an adapter. A single Docker Compose command starts the whole proof of concept, and the suite has 259 tests.

![The new order form with the chosen patient and the selected tests with their LOINC codes](/media/lab-orders-fhir-nueva-orden.webp "The doctor picks the patient and the tests; each one shows its LOINC code.")

## The order is a FHIR document with LOINC

Each order is a FHIR R4 `document` Bundle: a `Composition` as the order sheet and one `ServiceRequest` per test, carrying the LOINC code next to the clinic's local code. Every laboratory has its own catalog, and LOINC is the shared language between them. An order is refused while any test lacks a reviewed LOINC mapping, and the error names every pending code.

I validated the document that gets signed against base FHIR R4 with the HAPI validator:

| Tests | Size (bytes) | Errors | Warnings |
|---:|---:|---:|---:|
| 1 | 2,729 | 0 | 6 |
| 5 | 7,099 | 0 | 18 |
| 20 | 23,556 | 0 | 63 |

The warnings are of three kinds: resources without narrative, LOINC codes the validator cannot check without a terminology server, and the clinic's local code system, unknown by design.

## Two signatures and an encrypted link

I signed the order XML with XAdES and its PDF rendering with PAdES, and the PDF carries the hash of the XML. The package travels as a SMART Health Link encrypted with JWE, and the link holds no patient data. Each doctor seals their certificate under a passphrase only they know, with Argon2id and AES-256-GCM, and no endpoint returns a secret.

A doctor without a certificate of their own can sign with one that the signature provider [FirmaSegura](https://firmaseguraec.com) issues for that order, after checking their identity on the provider's site.

![The signing screen with the order's tests and the option of a certificate issued when signing](/media/lab-orders-fhir-firma.webp "Signing without a certificate of your own: the doctor accepts the provider's terms and proves their identity.")

![A signed order with its QR code, the list of tests and their LOINC codes](/media/lab-orders-fhir-qr.webp "The signed order ready to hand to the patient, with synthetic data.")

## Tampering does not go unnoticed

I altered a signed 20-test order as someone holding the link, who has the key, or someone without it could, and opened it in the receiver:

| Case | Change | Refused |
|---|---|---|
| X1 | XML: one test replaced | yes |
| X2 | XML: patient name changed | yes |
| X3 | XML: one `ServiceRequest` removed | yes |
| X4 | XML: another valid order by the same doctor | yes |
| P1 | PDF: one signed byte changed | yes |
| P2 | PDF: bytes appended after the signature | yes |
| P3 | PDF: the PDF of another order by the same doctor | yes |
| P4 | PDF: same content re-signed with another key | yes |
| E1 | Ciphertext changed without the key | yes |
| O1 | Outer JSON: patient name changed | no effect |
| S1 | Whole order changed and re-signed with another key | **no** |

All 9 alterations of the signed content were refused. The outer JSON has no effect because the receiver never reads content from it. Case S1 gets through: the receiver checks that the signature is valid, not whose it is. Solving it needs a registry of trusted issuers, and it stays open.

## The laboratory keeps its system

The lab receiver downloads the file, verifies both signatures and the hash, reads the order from the signed XML only and writes it to the FHIR server OpenELIS imports from. An order already received is not written twice.

![The lab receiver showing a received order, its signer and the list of LOINC tests](/media/lab-orders-fhir-receptor.webp "The receiver confirms the signature before writing the order.")

![The OpenELIS incoming orders list with the imported orders](/media/lab-orders-fhir-openelis.webp "Orders reach OpenELIS as incoming orders.")

On the clinic side, the catalog goes far with a single review step. The real limit is on the laboratory side, because OpenELIS recognizes a test only by LOINC:

| Side | Result |
|---|---|
| Clinic: orderable tests (reviewed mapping) | 27 of 30 (90%) |
| Clinic: proposed, not reviewed | 2 |
| Clinic: no mapping | 1 |
| OpenELIS: active tests with LOINC | 23 of 164 |
| Orderable tests OpenELIS imports | 6 of 27; 4 of 27 with the default catalog |

A laboratory adopting the scheme has to map its catalog first. Mapping one test from the OpenELIS UI took a first-time user about 3.7 minutes.

## What it costs in steps and time

I counted the inputs lab staff make to register a 20-test order for a new patient:

| Flow | Inputs |
|---|---:|
| Transcribe the order by hand | 31 |
| Import: receiver (paste the link or upload a photo of the QR) | 2 |
| Import: OpenELIS electronic orders | 8 to 9 |
| **Import, total** | **10 to 11** |

Importing takes about a third of the inputs and does not grow with the number of tests. The whole chain, from issuing the document to writing it to the lab's server, takes a median of 282 ms with the local signer. In real delivery, OpenELIS polling dominates; by default it runs every 120 seconds.

On the doctor's side, I timed three 20-test orders signed without a certificate of their own, against the provider's integration environment:

| Run | Order (s) | Signing (s) | Wait (s) | Total (s) |
|---:|---:|---:|---:|---:|
| 1 | 24.2 | 8.9 | 33.4 | 66.4 |
| 2 | 28.5 | 20.1 | 32.3 | 80.9 |
| 3 | 23.0 | 52.8 | 32.4 | 108.3 |
| **Median** | **24.2** | **20.1** | **32.4** | **80.9** |

In the third run the provider rejected the first face check and the doctor started again. These are three runs by one person who knows the system, not a user study.

## What I found running it end to end

I took an order signed with a real certificate all the way to OpenELIS, and the receiver verified the signature. In the same test, OpenELIS first refused an order for a demo patient because its default character set lacked the accented Spanish vowels. They had to be added to its configuration, a step any Spanish-speaking laboratory has to take before going live. I also saw that the national ID column of incoming orders stays empty, so staff search by name or date.

## Limits

No real doctors or laboratories took part: all data is synthetic and I chose the catalog's LOINC codes myself. An order wholly re-signed by a stranger still verifies, and the legal status of this signature in Ecuador is open.

## Contributions to OpenMRS

While building the OpenMRS integration I filed my first bug reports to the project ([Talk thread](https://talk.openmrs.org/t/50692)). In [O3-6448](https://openmrs.atlassian.net/browse/O3-6448), the content package registers SNOMED CT with a trailing slash, so a standard FHIR client finds no results. In [FM2-716](https://openmrs.atlassian.net/browse/FM2-716), a `based-on` search without a resource type ignored the filter. The maintainers explained that the `Type/id` form is the intended one, I checked that my integration was not affected and closed the ticket.

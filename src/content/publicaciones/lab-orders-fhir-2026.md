---
titulo: >-
  Órdenes de laboratorio firmadas y portadas por el paciente con HL7 FHIR y
  LOINC: una prueba de concepto y su evaluación con datos sintéticos para la
  práctica privada en Ecuador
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
  - firma electrónica
  - SMART Health Links
  - OpenELIS
  - datos sintéticos
---

En la práctica privada en Ecuador, las órdenes de laboratorio suelen circular en papel y el laboratorio vuelve a digitar cada examen en su propio sistema. No encontré ninguna descripción técnica publicada de un intercambio digital de tales órdenes entre clínicas y laboratorios independientes en el país. Construí una prueba de concepto en la que un médico emite una orden como documento HL7 FHIR R4 con códigos de examen LOINC, firmado con XAdES y PAdES, y entrega al paciente un SMART Health Link como código QR. El receptor del laboratorio verifica la firma y escribe la orden en un servidor FHIR que un OpenELIS Global sin modificar importa. Con datos sintéticos, el documento firmado no tuvo errores de validación FHIR R4, 27 de 30 exámenes de la clínica fueron ordenables con mapeos a LOINC revisados, y las 9 alteraciones del contenido firmado fueron rechazadas. Importar una orden de 20 exámenes requirió de 10 a 11 entradas en lugar de 31. Un médico sin certificado obtuvo una orden firmada en una mediana de 81 s. Las principales limitaciones son que no participaron médicos ni laboratorios reales, que OpenELIS por defecto importa solo 4 de 27 exámenes, que una orden íntegramente refirmada por un extraño aún se verifica, y que el estatus legal de la firma está abierto.

El artículo está publicado en inglés y en español en [Zenodo](https://doi.org/10.5281/zenodo.25024100).

---
titulo: lab-orders-fhir, órdenes de laboratorio firmadas que el paciente lleva en un QR
desc: Prototipo de una idea en el que un médico emite una orden de laboratorio como documento HL7 FHIR R4 firmado, el paciente la lleva como QR y cualquier laboratorio la verifica e importa en un OpenELIS sin modificar.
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
  - firma electrónica
  - OpenMRS
  - OpenELIS
  - interoperabilidad de laboratorios
  - datos sintéticos
  - ciencia abierta
repo: https://github.com/MrT-coder/lab-orders-fhir-public
destacado: false
borrador: false
---

En la práctica privada en Ecuador, una orden de laboratorio suele circular en papel y el laboratorio vuelve a digitar cada examen en su sistema. No encontré ninguna descripción técnica publicada de un intercambio digital de órdenes entre clínicas y laboratorios independientes en el país. Construí el prototipo de una idea para cambiar eso: el médico emite la orden firmada, el paciente la lleva como un código QR y elige el laboratorio, y ese laboratorio la verifica y la importa sin transcribirla.

Lo probé con datos sintéticos y publiqué el diseño y la evaluación en un [artículo con DOI](https://doi.org/10.5281/zenodo.25024100), en inglés y en español. El código está en dos repositorios: el [servicio y el receptor del laboratorio](https://github.com/MrT-coder/lab-orders-fhir-public) y la [aplicación web del médico](https://github.com/MrT-coder/lab-orders-fhir-web-public).

## Tres partes y ninguna se modifica

Intervienen la clínica, el paciente y el laboratorio. La clínica puede usar OpenMRS como historia clínica, y el laboratorio usa OpenELIS Global como sistema de información. Ninguno de los dos se modifica: OpenMRS envía sus órdenes al servicio para firmarlas y OpenELIS las importa desde un servidor FHIR que consulta periódicamente. El servicio sigue una arquitectura hexagonal: la firma, el proveedor de certificados y el servidor FHIR del laboratorio están detrás de un puerto cada uno, así que cambiar de proveedor significa escribir un adaptador. Un solo comando de Docker Compose levanta toda la prueba de concepto, y el conjunto tiene 259 pruebas.

![Formulario de nueva orden con el paciente elegido y los exámenes marcados con su código LOINC](/media/lab-orders-fhir-nueva-orden.webp "El médico elige al paciente y los exámenes; cada uno muestra su código LOINC.")

## La orden es un documento FHIR con LOINC

Cada orden es un `Bundle` de tipo `document` de FHIR R4: una `Composition` como hoja de la orden y un `ServiceRequest` por examen, con el código LOINC junto al código local de la clínica. Cada laboratorio usa su propio catálogo, y LOINC es el idioma común entre ellos. Una orden se rechaza mientras algún examen no tenga un mapeo LOINC revisado, y el error nombra cada código pendiente.

Validé el documento que se firma contra FHIR R4 base con el validador de HAPI:

| Exámenes | Tamaño (bytes) | Errores | Advertencias |
|---:|---:|---:|---:|
| 1 | 2 729 | 0 | 6 |
| 5 | 7 099 | 0 | 18 |
| 20 | 23 556 | 0 | 63 |

Las advertencias son de tres tipos: recursos sin narrativa, códigos LOINC que el validador no comprueba sin un servidor de terminología y el sistema de códigos local de la clínica, desconocido por diseño.

## Firma doble y enlace cifrado

Firmé el XML de la orden con XAdES y su versión en PDF con PAdES, y el PDF lleva estampado el hash del XML. El paquete viaja como un SMART Health Link cifrado con JWE, y el enlace no lleva datos del paciente. Cada médico sella su certificado con una frase que solo él conoce, con Argon2id y AES-256-GCM, y ningún endpoint devuelve un secreto.

Un médico sin certificado propio puede firmar con uno que el proveedor de firma [FirmaSegura](https://firmaseguraec.com) emite para esa orden, después de validar su identidad en el sitio del proveedor.

![Pantalla de firma con los exámenes de la orden y la opción de certificado emitido al firmar](/media/lab-orders-fhir-firma.webp "La firma sin certificado propio: el médico acepta los términos del proveedor y valida su identidad.")

![Orden firmada con su código QR, la lista de exámenes y los códigos LOINC](/media/lab-orders-fhir-qr.webp "La orden firmada lista para entregar al paciente, con datos sintéticos.")

## Alterar la orden no pasa desapercibido

Alteré una orden firmada de 20 exámenes como podría hacerlo quien tiene el enlace, que posee la clave, o alguien sin ella, y la abrí en el receptor:

| Caso | Cambio | Rechazada |
|---|---|---|
| X1 | XML: un examen reemplazado | sí |
| X2 | XML: nombre del paciente cambiado | sí |
| X3 | XML: un `ServiceRequest` eliminado | sí |
| X4 | XML: otra orden válida del mismo médico | sí |
| P1 | PDF: un byte firmado cambiado | sí |
| P2 | PDF: bytes añadidos después de la firma | sí |
| P3 | PDF: el PDF de otra orden del mismo médico | sí |
| P4 | PDF: mismo contenido refirmado con otra clave | sí |
| E1 | Texto cifrado cambiado sin la clave | sí |
| O1 | JSON externo: nombre del paciente cambiado | sin efecto |
| S1 | Orden completa cambiada y refirmada con otra clave | **no** |

Las 9 alteraciones del contenido firmado fueron rechazadas. El JSON externo no tiene efecto porque el receptor nunca lee contenido de él. El caso S1 sí pasa: el receptor comprueba que la firma es válida, no a quién pertenece. Resolverlo necesita un registro de emisores de confianza, y queda abierto.

## El laboratorio no cambia su sistema

El receptor del laboratorio descarga el archivo, verifica las dos firmas y el hash, lee la orden solo desde el XML firmado y la escribe en el servidor FHIR que OpenELIS importa. Una orden ya recibida no se escribe dos veces.

![El receptor del laboratorio con la orden recibida, el firmante y la lista de exámenes LOINC](/media/lab-orders-fhir-receptor.webp "El receptor confirma la firma antes de escribir la orden.")

![La bandeja de órdenes entrantes de OpenELIS con las órdenes importadas](/media/lab-orders-fhir-openelis.webp "Las órdenes llegan a OpenELIS como órdenes entrantes.")

Del lado de la clínica, el catálogo llega lejos con un solo paso de revisión. Del lado del laboratorio está el límite real, porque OpenELIS reconoce un examen solo por LOINC:

| Lado | Resultado |
|---|---|
| Clínica: exámenes ordenables (mapeo revisado) | 27 de 30 (90 %) |
| Clínica: propuestos sin revisar | 2 |
| Clínica: sin mapeo | 1 |
| OpenELIS: exámenes activos con LOINC | 23 de 164 |
| Exámenes ordenables que OpenELIS importa | 6 de 27; 4 de 27 con el catálogo por defecto |

Un laboratorio que adopte el esquema tiene que mapear primero su catálogo. Mapear un examen desde la interfaz de OpenELIS le tomó unos 3,7 minutos a un usuario nuevo.

## Cuánto cuesta en pasos y en tiempo

Conté las entradas que hace el personal del laboratorio para registrar una orden de 20 exámenes de un paciente nuevo:

| Flujo | Entradas |
|---|---:|
| Transcribir la orden a mano | 31 |
| Importar: receptor (pegar el enlace o subir la foto del QR) | 2 |
| Importar: órdenes electrónicas de OpenELIS | 8 a 9 |
| **Importar, total** | **10 a 11** |

Importar requiere cerca de un tercio de las entradas y no crece con el número de exámenes. La cadena completa, desde emitir el documento hasta escribirlo en el servidor del laboratorio, toma una mediana de 282 ms con el firmador local. En la entrega real domina la consulta periódica de OpenELIS, que por defecto ocurre cada 120 segundos.

Del lado del médico, cronometré tres órdenes de 20 exámenes firmadas sin certificado propio, contra el entorno de integración del proveedor:

| Ejecución | Orden (s) | Firma (s) | Espera (s) | Total (s) |
|---:|---:|---:|---:|---:|
| 1 | 24,2 | 8,9 | 33,4 | 66,4 |
| 2 | 28,5 | 20,1 | 32,3 | 80,9 |
| 3 | 23,0 | 52,8 | 32,4 | 108,3 |
| **Mediana** | **24,2** | **20,1** | **32,4** | **80,9** |

En la tercera ejecución el proveedor rechazó la primera validación facial y el médico empezó de nuevo. Son tres ejecuciones de una persona que conoce el sistema, no un estudio con usuarios.

## Lo que encontré al probarlo de punta a punta

Llevé una orden firmada con un certificado real hasta OpenELIS, y el receptor verificó la firma. En esa misma prueba, OpenELIS rechazó al principio la orden de un paciente de demostración porque su conjunto de caracteres por defecto no incluía las vocales con tilde del español. Hubo que agregarlas a su configuración, un paso que cualquier laboratorio hispanohablante tiene que dar antes de operar. También vi que la columna de cédula de las órdenes entrantes queda vacía, así que el personal busca por nombre o fecha.

## Límites

No participaron médicos ni laboratorios reales: todos los datos son sintéticos y los códigos LOINC del catálogo los elegí yo. Una orden refirmada por completo por un extraño todavía se verifica, y el estatus legal de esta firma en Ecuador está abierto.

## Aportes a OpenMRS

Al construir la integración con OpenMRS reporté mis primeros bugs al proyecto ([hilo en Talk](https://talk.openmrs.org/t/50692)). En [O3-6448](https://openmrs.atlassian.net/browse/O3-6448), el paquete de contenido registra SNOMED CT con una barra final, así que un cliente FHIR estándar no encuentra resultados. En [FM2-716](https://openmrs.atlassian.net/browse/FM2-716), una búsqueda `based-on` sin tipo de recurso ignoraba el filtro. Los mantenedores explicaron que la forma `Type/id` es la esperada, comprobé que mi integración no se veía afectada y cerré el ticket.

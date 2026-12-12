---
titulo: OpenMRS
desc: Plataforma abierta de historias clínicas.
area: salud
rol: contribuidor nuevo
url: https://openmrs.org
proyectos:
  - lab-orders-fhir
borrador: false
---

Reporto los bugs que encuentro al integrarlo y verifico con pruebas los reportes
de otros en el foro de la comunidad. Esto es lo que llevo:

- **Prueba de concepto:** [presenté en Talk](https://talk.openmrs.org/t/50746)
  cómo las órdenes de laboratorio de O3 se convierten en órdenes FHIR R4 firmadas
  que OpenELIS Global importa sin modificaciones.
- **Documentación:** agregué a la wiki la sección de bloqueo de usuarios para la
  versión 2.9.0+, contrastada con el código de openmrs-core
  ([hilo](https://talk.openmrs.org/t/50674)).
- **Reportes:** la URL de SNOMED CT con una barra final en el paquete de
  contenido ([O3-6448](https://openmrs.atlassian.net/browse/O3-6448)) y la falla
  de instalación del SDK 6.9.0, ya corregida por el proyecto
  ([hilo](https://talk.openmrs.org/t/50446)).
- **Análisis:** por qué la búsqueda de pacientes similares dejó de respetar el
  rango de años de nacimiento ([hilo](https://talk.openmrs.org/t/50713)).

Mi perfil en la comunidad: [talk.openmrs.org/u/josuebmll](https://talk.openmrs.org/u/josuebmll)

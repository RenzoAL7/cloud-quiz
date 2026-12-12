# Cloud Quiz

Mi banco de preguntas para practicar certificaciones cloud: **https://cloud-quiz.renzoaguilar.dev**

Es una página estática (HTML + CSS + JS, sin dependencias). El progreso se guarda en el
`localStorage` de cada navegador; desde **Importar y respaldo** se descarga y restaura.

## Qué incluye

- **Banco de preguntas:** filtros por dominio, dificultad y estado (sin responder, correctas,
  incorrectas, marcadas), búsqueda, orden aleatorio o "más falladas primero", explicación de
  cada respuesta y preguntas de selección múltiple.
- **Simulacro de examen:** número de preguntas, tiempo, dominios y origen (todas, sin responder,
  falladas o marcadas). Temporizador, mapa de preguntas, marcar para revisar, atajos de teclado
  y calificación final por dominio con revisión.
- **Estadísticas:** acierto y cobertura por dominio y dificultad, y evolución de los simulacros.
- **Importar:** agrega certificaciones o preguntas desde un JSON (formato y prompt en la app).
- **Modo desarrollador:** en `#/dev` (sin enlace en la página) se agregan, editan, ocultan y quitan
  preguntas y exámenes. Los cambios quedan solo en el navegador donde se hacen y van en el respaldo;
  no es un control de acceso ni modifica la página publicada.

Los Associate de AWS (SAA-C03, DVA-C03, SOA-C03, DEA-C01 y MLA-C02) vienen como bloques sin preguntas.

## Probar en local

```bash
python3 -m http.server 8765 --directory site
```

y abre http://localhost:8765. También funciona abriendo `site/index.html` directamente.

## Agregar preguntas al repo

Cada certificación es un archivo en `site/bancos/` (copia la estructura de
`site/bancos/aws-clf-c02.js`) incluido con su `<script>` en `site/index.html`, antes de `app.js`
y con `?v=dev`:

```json
{
  "id": "aws-025",
  "dominio": "Seguridad y cumplimiento",
  "dificultad": "facil | intermedio | dificil",
  "pregunta": "¿...?",
  "opciones": ["A", "B", "C", "D"],
  "correctas": [2],
  "explicacion": "Por qué..."
}
```

`correctas` usa índices desde 0; con más de uno, la pregunta es de selección múltiple. Antes de
subir, valida los bancos:

```bash
node scripts/validar-bancos.mjs
```

## Despliegue

Igual que StoryTrail y peru-spend-tracker, en K3s-Cortex:

1. **CI** (`ci.yml`): en cada PR y push revisa la sintaxis, valida los bancos y renderiza los
   manifiestos.
2. **Despliegue** (`deploy.yml`): cada push a `main` que toque `site/`, `docker/` o `deploy/`
   construye la imagen ARM64 (Nginx sin privilegios, `docker/site.Dockerfile`), la prueba, la
   publica en `ghcr.io/renzoal7/cloud-quiz` y fija su digest en
   `apps/cloud-quiz/overlays/prod` de RenzoAL7/K3s-Cortex. Argo CD (`cloud-quiz-prod`) lo aplica.
3. **Monitor** (`monitor.yml`): cada 3 horas revisa el sitio público y abre un issue si falla.

Cloudflare (proxy, SSL "Flexible") → balanceador de OCI → Traefik → `cloud-quiz` por el host
`cloud-quiz.renzoaguilar.dev` (`deploy/k3s/base/site.yaml`).

Necesita el secreto `CORTEX_REPO_TOKEN` (escritura en K3s-Cortex) y que el paquete de GHCR sea
público para que el clúster pueda descargar la imagen.

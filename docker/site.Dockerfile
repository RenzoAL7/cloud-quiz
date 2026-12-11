# syntax=docker/dockerfile:1
# Etapa 1: la pagina, con la version del commit en las URLs de CSS y JS. El codigo fuente usa
# "?v=dev"; aqui se cambia por el commit, asi cada despliegue pide URLs nuevas y ningun navegador
# reutiliza una copia vieja de estos archivos. No depende de la arquitectura.
FROM --platform=$BUILDPLATFORM alpine:3.22.7 AS page
ARG VCS_REF=dev
WORKDIR /site
COPY site ./
RUN v=$(printf '%s' "$VCS_REF" | cut -c1-12) \
    && sed -i "s/?v=dev/?v=$v/g" index.html \
    && ! grep -q "?v=dev" index.html \
    && grep -q "app.js?v=$v" index.html

# Etapa 2: solo los archivos estaticos, servidos por Nginx sin privilegios en el puerto 8080.
FROM nginxinc/nginx-unprivileged:1.31.7-alpine
ARG VCS_REF=dev
COPY docker/nginx-site.conf /etc/nginx/conf.d/default.conf
COPY --from=page /site /usr/share/nginx/html
LABEL org.opencontainers.image.source=https://github.com/RenzoAL7/cloud-quiz \
      org.opencontainers.image.revision=$VCS_REF

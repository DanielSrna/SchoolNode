# SchoolNode

Sistema de gestión escolar para la automatización de matrículas y el control financiero de centros de educación no formal. SchoolNode es una aplicación web desarrollada bajo el patrón de arquitectura Modelo-Vista-Controlador (MVC), construida con Node.js, Express y MongoDB, que integra la automatización del proceso de matrícula, el recaudo financiero presencial y en línea mediante la pasarela de pagos Stripe, la generación de facturas en PDF y un esquema de seguridad basado en autenticación JWT con rotación de tokens y control de acceso por roles (RBAC).

El proyecto constituye un trabajo de grado aplicado de la Universidad Nacional Abierta y a Distancia (UNAD), programa de Ingeniería de Sistemas, año 2026, validado en un caso de estudio real con el centro de enseñanza "Motos BSA la 23" en Tuluá, Valle del Cauca.

---

## Tabla de contenidos

- [Características principales](#características-principales)
- [Stack tecnológico](#stack-tecnológico)
- [Arquitectura](#arquitectura)
- [Inicio rápido](#inicio-rápido)
- [Variables de entorno](#variables-de-entorno)
- [Scripts disponibles](#scripts-disponibles)
- [Pruebas automatizadas](#pruebas-automatizadas)
- [Seguridad](#seguridad)
- [API REST](#api-rest)
- [Envío de correos](#envío-de-correos)
- [Menú maestro de desarrollo](#menú-maestro-de-desarrollo)
- [Despliegue](#despliegue)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Licencia y autor](#licencia-y-autor)

---

## Características principales

### Gestión académica
- Registro y administración completa de estudiantes, con cédula única, búsqueda por cédula y paginación.
- Gestión de cursos (nombre, descripción, precio, duración) con borrado lógico.
- Gestión de aulas con capacidad configurable y cálculo de población actual en tiempo real.
- Matrículas que vinculan estudiante, curso y aula, aplicando reglas de negocio: matrícula única activa por estudiante, curso activo y control de cupos del aula.
- Semaforización automática de matrículas por vencimiento: los estados activa, vencida y morosa se actualizan al consultar los listados.
- Migración de estudiantes entre aulas con validación de cupo y cancelación de matrículas como borrado lógico.
- Filtros de matrículas por estado, curso y cédula del estudiante, con paginación.

### Recaudo financiero
- Registro de pagos físicos (parciales o totales) con recálculo automático del saldo pendiente.
- Pago en línea mediante la pasarela de pagos Stripe, con sesiones de checkout y acreditación automática vía webhooks.
- Verificación criptográfica de la firma de cada webhook e idempotencia: un evento reintentado no duplica la acreditación.
- Generación de facturas de pago total y recibos de aporte en PDF con la identidad institucional (logo, colores y datos fiscales).
- Recordatorio de pago por correo al estudiante, tanto individual como masivo para matrículas morosas y vencidas.

### Registro público
- Portal de auto-registro para aspirantes (`/registro`), embebible en el sitio web de la institución.
- Selección de curso, asignación automática del aula con cupo disponible y pago en línea al finalizar el registro.
- Confirmación de pago con correo electrónico de bienvenida y próximos pasos.

### Comunicación y administración
- Notificaciones internas de empleados hacia administradores, con contador de no leídas en la cabecera.
- Cambio de credenciales (correo y contraseña) con verificación por código de 6 dígitos enviado por correo.
- Recuperación de contraseña sin sesión, con código por correo e invalidación de todas las sesiones activas.
- Configuración institucional dinámica: nombre, NIT, ubicación, colores, logo y parámetros de facturación.
- Auditoría de acciones: registro de quién creó, modificó, canceló o registró pagos, con filtros y paginación.
- Modo oscuro persistente y diseño responsive para escritorio, tablet y celular.
- Tutorial guiado de la interfaz en la primera visita (escritorio).

---

## Stack tecnológico

| Capa | Tecnología | Propósito |
|---|---|---|
| Entorno de ejecución | Node.js 20+ | Servidor y ejecución de JavaScript |
| Framework | Express.js 4 | Enrutamiento, middlewares y servidor HTTP |
| Base de datos | MongoDB + Mongoose 8 | Persistencia NoSQL con esquemas y validaciones |
| Base de datos en la nube | MongoDB Atlas | Alojamiento administrado con respaldos automáticos |
| Motor de plantillas | EJS | Renderizado de vistas en el servidor |
| Interfaz | Bootstrap 5.3 (vendored localmente) | Diseño responsive con tema claro y oscuro |
| Autenticación | jsonwebtoken + bcrypt | Tokens JWT con rotación y hasheo de contraseñas |
| Pagos | Stripe API 16 | Sesiones de checkout y webhooks |
| Correo | Nodemailer (Gmail SMTP) | Códigos de verificación y recordatorios |
| Validación | express-validator | Validación de entrada en las rutas |
| Pruebas | node:test (runner nativo) | Suite de pruebas unitarias e integración |
| Logging | Winston | Registro estructurado de eventos |
| Facturación | PDFKit | Generación de facturas en PDF |
| Contenedores | Docker / Docker Compose | Empaquetado y despliegue reproducible |
| Control de versiones | Git / GitHub | Gestión del código fuente |

---

## Arquitectura

SchoolNode sigue el patrón Modelo-Vista-Controlador (MVC) con una separación estricta en capas:

- **Rutas**: definen los endpoints HTTP, aplican validaciones con express-validator y delegan en los controladores.
- **Controladores**: orquestan la petición, invocan los servicios o modelos y traducen el resultado a una respuesta HTTP.
- **Servicios**: concentran la lógica transversal (sesiones, pagos, facturas, recordatorios de correo).
- **Modelos**: definen los esquemas Mongoose con sus reglas de negocio (métodos de instancia y estáticos).
- **Vistas**: plantillas EJS con parciales reutilizables (sidebar, header) y recursos estáticos locales.
- **Middlewares**: autenticación con auto-refresh, autorización por roles y validación de campos.

### Entidades principales

| Entidad | Descripción |
|---|---|
| User | Administradores y empleados; sesiones con refresh token hasheado |
| Estudiante | Expediente con cédula única; paginación y búsqueda |
| Curso | Oferta académica con precio; el precio define el saldo inicial de la matrícula |
| Aula | Capacidad y población calculada en tiempo real para el control de cupos |
| Matricula | Entidad central: estudiante, curso, aula, pagos embebidos, saldo y semaforización |
| Configuracion | Singleton con identidad institucional y parámetros de facturación |
| Notificacion | Mensajes internos de empleados hacia administradores |
| TokenAccion | Códigos de 6 dígitos con vigencia para cambios de credenciales y recuperación |
| Auditoria | Trazabilidad de las acciones sensibles del sistema |
| CorreoDemo | Registro de correos generados en modo demo (últimos 50) |

---

## Inicio rápido

### Requisitos previos

- Node.js 20 o superior (requerido por node:test y fetch nativo).
- MongoDB: Atlas (recomendado para producción) o instancia local en 127.0.0.1:27017 (para pruebas).
- Cuenta de Stripe (modo test para desarrollo).
- Cuenta de Gmail con contraseña de aplicación (para el envío de correos).
- Docker (opcional, para el despliegue en contenedores).

### Instalación local

```bash
# 1. Clonar el repositorio e instalar dependencias
git clone git@github.com:DanielSrna/SchoolNode.git
cd SchoolNode
npm install

# 2. Configurar variables de entorno
cp .env.example .env
# Editar .env con las credenciales (ver la sección Variables de entorno)

# 3. Cargar datos de demostración (opcional)
npm run seed

# 4. Iniciar el servidor en modo desarrollo
npm run dev
```

La aplicación queda disponible en http://localhost:3000.

### Instalación con Docker

Requisitos: Docker Desktop (Windows/macOS) o Docker Engine con el plugin Compose v2 (`docker compose`).

```bash
# 1. Levantar todo y ver la guía rápida (no inunda la pantalla)
npm run docker:up

# 2. Cargar los datos de demostración (borra y recrea las colecciones)
npm run docker:seed

# 3. Consultar estado y logs cuando quieras
npm run docker:status
npm run docker:logs
```

`npm run docker:up` levanta los contenedores en segundo plano (`docker compose up -d --build`), muestra el tutorial y termina. Ya no hay un ciclo de monitoreo llenando la pantalla: el estado y los logs se consultan con los scripts de abajo cuando tú quieras.

Servicios disponibles:

| Servicio | URL / puerto | Descripción |
|---|---|---|
| Aplicación | http://localhost:3000 | SchoolNode (modo demo activado por defecto) |
| Mailpit | http://localhost:8025 | Bandeja web donde se capturan todos los correos (códigos, recordatorios, confirmaciones) |
| MongoDB | 127.0.0.1:27017 | Base de datos local persistente en el volumen `mongo_data` |

#### Scripts npm de Docker

| Comando | Qué hace |
|---|---|
| `npm run docker:up` | Levanta todo y muestra el tutorial |
| `npm run docker:tutorial` | Vuelve a mostrar el tutorial con todos los comandos |
| `npm run docker:status` | Muestra una vez el estado de la app, MongoDB y Mailpit |
| `npm run docker:seed` | Carga/restaura los datos de demostración (borra colecciones) |
| `npm run docker:logs` | Logs en vivo de la aplicación (Winston) |
| `npm run docker:logs:mongo` | Logs en vivo de MongoDB |
| `npm run docker:logs:mailpit` | Logs en vivo de Mailpit |
| `npm run docker:logs:all` | Logs en vivo de todos los servicios |
| `npm run docker:mail` | Lista los últimos correos capturados en Mailpit |
| `npm run docker:watch` | Tablero en vivo cada 10 s: estado, salud, CPU/RAM, uptime, latencia y correos |
| `npm run docker:open` | Abre la app y Mailpit en el navegador (`-- app` o `-- mailpit` para uno solo) |
| `npm run docker:shell` | Abre una terminal dentro del contenedor `app` |
| `npm run docker:down` | Apaga los contenedores (conserva los datos de MongoDB) |

#### Tutorial rápido

1. Abre **http://localhost:3000** e inicia sesión con `admin@schoolnode.com` / `Admin123!`.
2. Prueba el **Menú maestro de desarrollo** (aparece porque `DEMO_MODE=true`): envía un correo de prueba, simula un webhook de Stripe, crea matrículas demo, etc.
3. Abre **http://localhost:8025** (Mailpit) o ejecuta `npm run docker:mail`: ahí aparecen todos los correos capturados. Para probar el flujo real, desde el login pide recuperar la contraseña y verás llegar el código de 6 dígitos.
4. Si necesitas datos de ejemplo, ejecuta `npm run docker:seed` (la app debe estar levantada).
5. La aplicación usa **Winston** para logs (consola, con fecha, nivel y color); se ven con `npm run docker:logs`. Los logs de MongoDB se consultan con `npm run docker:logs:mongo`.

El compose funciona sin crear `.env`: trae valores por defecto para desarrollo local y Stripe en modo simulación. Si necesitas cambiar algo, crea un `.env` junto al `docker-compose.yml` o define las variables en tu shell (`APP_PORT`, `MONGO_PORT`, `MAILPIT_UI_PORT`, `DEMO_MODE`, `SMTP_HOST`, `EMAIL_USER`, `EMAIL_APP_PASSWORD`, etc.). Para usar Gmail real en lugar de Mailpit, define `SMTP_HOST=` (vacío) y las credenciales de Gmail.

Para detener los contenedores:

```bash
npm run docker:down       # conserva los datos de MongoDB
# o si quieres borrar también los datos:
docker compose down -v
```

---

## Variables de entorno

| Variable | Descripción | Valor por defecto |
|---|---|---|
| NODE_ENV | Entorno de ejecución: development, production o test | development |
| PORT | Puerto del servidor | 3000 |
| APP_URL | URL pública de la aplicación (callbacks de Stripe y enlaces de correos) | — |
| MONGODB_URI | Cadena de conexión a MongoDB (Atlas o local) | — |
| MONGO_POOL_SIZE | Tamaño del pool de conexiones a MongoDB | 50 |
| JWT_SECRET | Secreto de firma de los access tokens | — |
| JWT_REFRESH_SECRET | Secreto de firma de los refresh tokens | — |
| JWT_ACCESS_EXPIRATION | Vida del access token | 15m |
| JWT_REFRESH_EXPIRATION | Vida del refresh token | 7d |
| STRIPE_SECRET_KEY | Clave secreta de Stripe (test o live) | — |
| STRIPE_PUBLISHABLE_KEY | Clave pública de Stripe | — |
| STRIPE_WEBHOOK_SECRET | Secreto del webhook de Stripe | — |
| EMAIL_USER | Cuenta Gmail que envía los correos | — |
| EMAIL_APP_PASSWORD | Contraseña de aplicación de Google | — |
| SMTP_HOST | Servidor SMTP genérico (si se define, tiene prioridad sobre Gmail; en Docker apunta a Mailpit) | — |
| SMTP_PORT | Puerto del servidor SMTP | 1025 |
| SMTP_SECURE | Usa TLS directo en SMTP (`true`/`false`) | false |
| SMTP_USER | Usuario SMTP opcional | — |
| SMTP_PASS | Contraseña SMTP opcional | — |
| LOGIN_RATE_LIMIT_MAX | Intentos máximos de login por IP en 15 minutos | 10 |
| API_RATE_LIMIT_MAX | Peticiones máximas por IP en 15 minutos | 300 |
| DEMO_MODE | Activa el Menú maestro de desarrollo y el registro de correos demo | false |

Nota: las claves de Stripe que contengan los textos "replace" o "change" ponen el sistema en modo simulación, sin contacto con la pasarela real.

---

## Scripts disponibles

| Comando | Descripción |
|---|---|
| npm run dev | Desarrollo con nodemon (reinicio automático) |
| npm start | Inicio en producción |
| npm start:prod | Inicio forzando NODE_ENV=production |
| npm test | Ejecuta la suite completa (requiere MongoDB local en 127.0.0.1:27017) |
| npm run check:frontend | Verifica estilos, recursos y firmas SRI del frontend |
| npm run check:correos | Envía correos reales de verificación (configurable con CORREO_DESTINO) |
| npm run seed | Carga datos de demostración (borra y recrea las colecciones) |
| npm run arreglar-saldos | Recalcula totales y saldos de las matrículas |
| npm run docker:up | Levanta los contenedores y muestra el tutorial |
| npm run docker:tutorial | Muestra el tutorial con todos los comandos de Docker |
| npm run docker:status | Muestra el estado de los contenedores |
| npm run docker:seed | Carga los datos de demostración en Docker |
| npm run docker:logs | Muestra los logs de la aplicación |
| npm run docker:logs:mongo | Muestra los logs de MongoDB |
| npm run docker:logs:mailpit | Muestra los logs de Mailpit |
| npm run docker:logs:all | Muestra los logs de todos los servicios |
| npm run docker:mail | Lista los correos capturados en Mailpit |
| npm run docker:watch | Tablero en vivo con estado, salud, CPU/RAM, uptime, latencia y correos |
| npm run docker:open | Abre la app y Mailpit en el navegador |
| npm run docker:shell | Abre una terminal dentro del contenedor de la app |
| npm run docker:down | Detiene los contenedores |

---

## Pruebas automatizadas

La suite está compuesta por 173 pruebas automatizadas con el runner nativo de Node (node:test), distribuidas en pruebas unitarias sobre los modelos y pruebas de integración sobre la API HTTP real. Cada archivo de pruebas utiliza su propia base de datos local aislada (`schoolnode_test_*`).

| Archivo | Cobertura |
|---|---|
| tests/modelos.test.js | Hasheo de contraseñas, validaciones, unicidad y reglas de negocio de los modelos |
| tests/api.test.js | Login, refresh, logout, validaciones y flujo completo estudiante-matrícula-pago-factura |
| tests/roles.test.js | Matriz completa de autorización entre roles admin y empleado |
| tests/auth.test.js | Rotación de tokens, reuso rechazado, auto-refresh, cookies httpOnly y usuarios desactivados |
| tests/matriculas.test.js | Doble matrícula, cupos, pagos parciales, morosidad, migración y filtros |
| tests/pagos.test.js | Sesiones de pago, webhooks con firma HMAC, idempotencia y correo de confirmación |
| tests/email.test.js | Códigos de verificación, recordatorio de pago, recuperación de contraseña y notificación masiva |
| tests/facturas.test.js | Generación de PDF, tipos, errores y logo institucional |
| tests/estudiantes.test.js | Paginación, búsqueda, duplicados y restricciones de eliminación |
| tests/empleados.test.js | CRUD de empleados, configuración y cambio de credenciales |
| tests/notificaciones.test.js | Notificaciones internas: creación, roles, contador y lectura |
| tests/auditoria.test.js | Registro y consulta del historial de acciones |
| tests/publico.test.js | Registro público, auto-matrícula y pago simulado |
| tests/pruebas.test.js | Herramientas del Menú maestro de desarrollo |
| tests/ratelimit.test.js | Bloqueo por intentos de login (HTTP 429) |
| tests/webhook.test.js | Firmas de webhook válidas e inválidas y eventos ignorados |

La suite ha permitido detectar y corregir defectos críticos de seguridad y finanzas antes de su exposición en producción, entre ellos: rotación de refresh tokens, renovación automática de sesiones, idempotencia del webhook de Stripe e índices únicos de matrículas.

---

## Seguridad

- Contraseñas hasheadas con bcrypt (10 rondas), nunca almacenadas en texto plano.
- Refresh tokens guardados hasheados con HMAC-SHA256 en la base de datos: un robo de datos no expone sesiones utilizables, sin el costo de cómputo de bcrypt en cada login.
- Sesiones con rotación de tokens: access token de 15 minutos y refresh token de 7 días en cookies httpOnly, SameSite y secure en producción, con renovación automática.
- Control de acceso basado en roles (RBAC) con matriz de permisos por endpoint.
- Doble capa de validación: express-validator en las rutas y restricciones en los esquemas Mongoose.
- Webhook de Stripe verificado con firma HMAC sobre el cuerpo crudo e idempotente.
- Rate limiting por IP en el login, la API general, la recuperación de contraseña y el registro público.
- Recursos de Bootstrap y Driver.js vendored localmente con integridad SRI, sin dependencias de CDN.
- Prevención de enumeración de cuentas en la recuperación de contraseña (respuesta uniforme).
- Validación estricta del logo institucional (solo data URIs de imagen base64).

---

## API REST

### Autenticación

| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| POST | /api/auth/login | Público | Inicio de sesión (con rate limiting) |
| POST | /api/auth/refresh | Sesión | Renovación con rotación de tokens |
| POST | /api/auth/logout | Sesión | Cierre de sesión |
| GET | /api/auth/me | Autenticado | Datos del usuario actual |
| POST | /api/auth/cambiar-email | Autenticado | Solicitar cambio de correo (código) |
| POST | /api/auth/cambiar-password | Autenticado | Solicitar cambio de contraseña (código) |
| POST | /api/auth/confirmar-cambio | Autenticado | Confirmar cambio con código |
| POST | /api/auth/solicitar-recuperacion | Público | Enviar código de recuperación |
| POST | /api/auth/confirmar-recuperacion | Público | Restablecer contraseña con código |

### Gestión

| Recurso | Ruta base | Permisos |
|---|---|---|
| Empleados | /api/empleados | Solo administrador |
| Cursos | /api/cursos | Lectura: todos · Escritura: administrador |
| Aulas | /api/aulas | Lectura: todos · Escritura: administrador |
| Estudiantes | /api/estudiantes | Lectura: todos · Escritura: administrador |
| Matrículas | /api/matriculas | Lectura: todos · Escritura: administrador |
| Configuración | /api/configuracion | Solo administrador |
| Notificaciones | /api/notificaciones | Autenticado (creación: solo empleados) |
| Auditoría | /api/auditoria | Solo administrador |

### Matrículas: acciones adicionales

| Método | Ruta | Descripción |
|---|---|---|
| POST | /api/matriculas/migrar | Migrar estudiante de aula (valida cupo) |
| POST | /api/matriculas/:id/notificar | Enviar recordatorio de pago al correo del estudiante |
| POST | /api/matriculas/notificar-masivo | Enviar recordatorios a matrículas morosas o vencidas |

El listado de matrículas acepta los parámetros de consulta estado, cursoId, cedula, page y limit, y devuelve matriculas, total, pages y currentPage.

### Pagos

| Método | Ruta | Descripción |
|---|---|---|
| POST | /api/pagos/crear-sesion | Crear sesión de Stripe (o simulación) |
| POST | /api/pagos/confirmar-simulacion | Confirmar pago simulado |
| POST | /api/pagos/fisico | Registrar pago físico |
| POST | /api/pagos/webhook/stripe | Webhook de Stripe (sin sesión, firma HMAC) |
| GET | /api/pagos/factura/:tipo/:matriculaId | Factura PDF (total o aporte) |

### Registro público

| Método | Ruta | Descripción |
|---|---|---|
| GET | /api/publico/cursos | Cursos activos para el formulario público |
| POST | /api/publico/registro | Auto-registro de estudiante y matrícula |
| POST | /api/publico/pagar | Crear sesión de pago del saldo |
| POST | /api/publico/confirmar-simulacion | Confirmar pago simulado (solo modo simulación) |

### Menú maestro de desarrollo (solo con DEMO_MODE=true y rol administrador)

| Método | Ruta | Descripción |
|---|---|---|
| GET | /api/pruebas/ultimo-codigo | Último código de verificación generado |
| GET | /api/pruebas/correos | Historial de correos generados en modo demo |
| POST | /api/pruebas/enviar-correo | Enviar correo de prueba a cualquier destinatario |
| POST | /api/pruebas/webhook-stripe | Simular webhook de Stripe con firma real |
| POST | /api/pruebas/simular-pago | Acreditar un monto a una matrícula |
| POST | /api/pruebas/forzar-vencimiento | Forzar el vencimiento de una matrícula |
| POST | /api/pruebas/crear-matricula-demo | Crear matrícula de prueba en un estado dado |
| POST | /api/pruebas/rotacion-demo | Demostrar la rotación de tokens |
| POST | /api/pruebas/datos-demo | Cargar datos de demostración sin borrar |
| POST | /api/pruebas/seed | Ejecutar el seed completo (borra los datos) |

### Vistas públicas

| Ruta | Descripción |
|---|---|
| /login | Inicio de sesión con nombre institucional y modo demo |
| /registro | Portal público de auto-registro y pago |
| /registro/exito | Confirmación pública de pago |
| /documentacion | Guía de uso, flujos y conexión de tecnologías |

---

## Envío de correos

Los correos se envían mediante Gmail SMTP (Nodemailer) con las credenciales del archivo .env. En NODE_ENV=test no se realiza ningún envío real: los correos quedan en memoria para las aserciones de las pruebas.

Flujos que envían correo:

1. Código de verificación para cambio de contraseña.
2. Código de verificación para cambio de correo.
3. Recordatorio de pago al estudiante (individual y masivo).
4. Confirmación de pago con los próximos pasos.
5. Notificación de cambio de credenciales del administrador.
6. Código de recuperación de contraseña.

La verificación con envíos reales se realiza con: CORREO_DESTINO=correo@ejemplo.com npm run check:correos.

---

## Menú maestro de desarrollo

Con DEMO_MODE=true, los administradores disponen de un panel flotante con herramientas para demostrar los aspectos difíciles de probar en una presentación:

- Ver el último código de verificación generado y el historial de correos.
- Enviar correos de prueba a cualquier destinatario.
- Simular el webhook de Stripe (presionar dos veces demuestra la idempotencia).
- Forzar el vencimiento de matrículas para ver la semaforización en vivo.
- Crear matrículas de prueba en estados activo, vencido o moroso.
- Demostrar la rotación de tokens con un usuario temporal.
- Cargar datos de demostración o ejecutar el seed completo.

El panel incluye una consola de resultados con registros con marca de tiempo y colores por tipo de evento.

---

## Despliegue

### Contenedores

El Dockerfile multietapa empaqueta la aplicación con Node.js 22, instala solo dependencias de producción, ejecuta como usuario sin privilegios y define un healthcheck. El docker-compose.yml levanta la aplicación, MongoDB 7 con volumen persistente y Mailpit para capturar los correos locales.

### Platform as a Service (Render)

La aplicación se despliega en Render conectando el repositorio de GitHub, con el comando de inicio npm start y las variables de entorno definidas en el panel (las mismas del archivo .env, incluyendo DEMO_MODE=true para el entorno de demostración). El archivo render.yaml documenta la configuración de despliegue.

### Webhook de Stripe

El endpoint público del webhook (https://dominio/api/pagos/webhook/stripe) debe registrarse en el panel de desarrolladores de Stripe con el evento checkout.session.completed y el secreto correspondiente en STRIPE_WEBHOOK_SECRET.

---

## Estructura del proyecto

```
SchoolNode/
├── src/
│   ├── config/         # Conexiones y configuración (DB, JWT, Stripe, mailer)
│   ├── controllers/    # Orquestación de peticiones
│   ├── models/         # Esquemas Mongoose con reglas de negocio
│   ├── services/       # Lógica transversal (sesiones, pagos, facturas)
│   ├── routes/         # Endpoints con validaciones
│   ├── middleware/     # Autenticación, roles y validación de campos
│   ├── views/          # Plantillas EJS (partials en la carpeta partials)
│   ├── public/         # CSS, JavaScript, imágenes y dependencias vendored
│   ├── seeds/          # Seed de datos y utilidades de mantenimiento
│   └── utils/          # Logger, cookies, manejo de errores y auditoría
├── scripts/            # Verificación del frontend y de los correos
├── tests/              # Suite de 173 pruebas automatizadas
├── Dockerfile
├── docker-compose.yml
├── render.yaml
└── .env.example
```

---

## Licencia y autor

Autor: Daniel Felipe Serna López, estudiante de Ingeniería de Sistemas de la Universidad Nacional Abierta y a Distancia (UNAD).

Licencia: MIT.

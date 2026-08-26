// tour.js - Tutorial guiado de SchoolNode con Driver.js
// Se muestra automáticamente en la primera visita y se puede repetir
// con el botón de tutorial del encabezado.

(function () {
  'use strict';

  const CLAVE_TOUR = 'schoolnode-tour-visto';

  // Carga los estilos y la librería de Driver.js (vendored localmente)
  function cargarDriver() {
    if (window.driver && window.driver.js) return Promise.resolve();

    return new Promise((resolve, reject) => {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = '/vendor/driver/driver.min.css';
      document.head.appendChild(css);

      const script = document.createElement('script');
      script.src = '/vendor/driver/driver.min.js';
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('No se pudo cargar el tutorial'));
      document.head.appendChild(script);
    });
  }

  // Define los pasos del recorrido según el rol del usuario
  function construirPasos() {
    const esAdmin = window.esAdmin === true;
    const pasos = [];

    pasos.push({
      element: '#sidebarLogo',
      popover: {
        title: 'Bienvenido a SchoolNode',
        description: 'Este tutorial te guiará por las secciones principales del sistema de gestión de matrículas y pagos.',
        side: 'right',
      },
    });

    if (esAdmin) {
      pasos.push({
        element: 'a[href="/dashboard"]',
        popover: {
          title: 'Dashboard',
          description: 'El panel general muestra los indicadores del sistema: estudiantes, matrículas activas, ingresos y morosos.',
          side: 'right',
        },
      });
    }

    pasos.push({
      element: 'a[href="/estudiantes"]',
      popover: {
        title: 'Estudiantes',
        description: 'Aquí gestionas los estudiantes: crearlos, editarlos, buscarlos por cédula y eliminarlos.',
        side: 'right',
      },
    });

    pasos.push({
      element: 'a[href="/cursos"]',
      popover: {
        title: 'Cursos y Aulas',
        description: 'Administra los cursos ofertados y las aulas con su capacidad y población actual.',
        side: 'right',
      },
    });

    pasos.push({
      element: 'a[href="/matriculas"]',
      popover: {
        title: 'Matrículas',
        description: 'Matricula estudiantes en cursos y aulas, controla cupos, cancela o migra matrículas y envía recordatorios de pago.',
        side: 'right',
      },
    });

    pasos.push({
      element: 'a[href="/pagos"]',
      popover: {
        title: 'Pagos',
        description: 'Registra pagos físicos, genera pagos en línea, descarga facturas en PDF y controla los saldos.',
        side: 'right',
      },
    });

    if (esAdmin) {
      pasos.push({
        element: 'a[href="/empleados"]',
        popover: {
          title: 'Empleados',
          description: 'Administra los usuarios del sistema: crea empleados, asigna roles y desactiva cuentas.',
          side: 'right',
        },
      });
    }

    if (esAdmin) {
      pasos.push({
        element: 'a[href="/auditoria"]',
        popover: {
          title: 'Auditoría',
          description: 'Consulta el historial de todas las acciones del sistema: quién creó, modificó, canceló o registró pagos, con filtros por entidad y usuario.',
          side: 'right',
        },
      });
    }

    pasos.push({
      element: 'a[href="/notificaciones"]',
      popover: {
        title: 'Notificaciones',
        description: esAdmin
          ? 'Aquí recibes las notificaciones internas que te envían los empleados.'
          : 'Envía notificaciones internas al administrador desde esta sección.',
        side: 'right',
      },
    });

    pasos.push({
      element: '#btnNotificaciones',
      popover: {
        title: 'Campana de notificaciones',
        description: 'El contador rojo te indica cuántas notificaciones nuevas sin leer tienes.',
        side: 'bottom',
      },
    });

    pasos.push({
      element: '#btnMiUsuario',
      popover: {
        title: 'Mi Usuario',
        description: 'Consulta tu información y cambia tu correo o contraseña con verificación por correo.',
        side: 'bottom',
      },
    });

    pasos.push({
      element: '#btnModoOscuro',
      popover: {
        title: 'Modo oscuro',
        description: 'Alterna entre el tema claro y el oscuro. Tu preferencia se guarda automáticamente.',
        side: 'bottom',
      },
    });

    pasos.push({
      element: 'a[href="/ayuda"]',
      popover: {
        title: 'Ayuda',
        description: 'Encuentra información sobre cada módulo y los permisos de tu rol.',
        side: 'bottom',
      },
    });

    if (esAdmin) {
      pasos.push({
        element: 'a[href="/ajustes"]',
        popover: {
          title: 'Ajustes',
          description: 'Configura la identidad de la institución, la facturación y las credenciales del administrador.',
          side: 'right',
        },
      });
    }

    pasos.push({
      element: '.sidebar-bottom a[href="/api/auth/logout"]',
      popover: {
        title: 'Cerrar sesión',
        description: 'Finaliza tu sesión de forma segura cuando termines de trabajar.',
        side: 'right',
      },
    });

    return pasos;
  }

  async function iniciarTour() {
    try {
      await cargarDriver();
      const driverObj = window.driver.js.driver({
        showProgress: true,
        steps: construirPasos(),
      });
      driverObj.drive();
    } catch (error) {
      console.error('Error iniciando el tutorial:', error);
    }
  }

  // Primer acceso: mostrar el tutorial automáticamente UNA sola vez por navegador.
  // Solo en escritorio (>= 992px, el breakpoint del sidebar): en móvil/tablet el
  // overlay de Driver.js se ve defectuoso, así que no se inicia ni se consume
  // la marca de "ya visto" (si luego entran en escritorio, sí se muestra).
  function intentarAutoInicio() {
    if (!window.matchMedia('(min-width: 992px)').matches) return;
    if (localStorage.getItem(CLAVE_TOUR)) return;
    if (!document.querySelector('.sidebar')) return;

    localStorage.setItem(CLAVE_TOUR, '1');
    setTimeout(iniciarTour, 800);
  }

  document.addEventListener('DOMContentLoaded', intentarAutoInicio);
})();

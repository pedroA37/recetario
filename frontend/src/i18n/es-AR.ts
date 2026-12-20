// Todos los textos que ve el usuario, en español rioplatense (ESPECIFICACION.md §10).
export const t = {
  appName: 'Recetario',
  install: {
    eyebrow: 'Recetario',
    title: 'Tus recetas, en tu bolsillo.',
    subtitle: 'Sin feed. Sin ruido. Sin internet si hace falta.',
    lead: 'Guardá tus recetas, cociná paso a paso con timers, armá la lista del súper y compartí solo con quien vos quieras.',
    installButton: 'Instalar Recetario',
    installing: 'Instalando…',
    installed: 'Recetario ya está instalada en este dispositivo.',
    openApp: 'Abrir mi recetario',
    useInBrowser: 'Usar en el navegador',
    howTo: 'Cómo instalarla',
    methods: {
      ios: {
        title: 'En iPhone o iPad',
        steps: ['Tocá el botón Compartir (el cuadrado con la flecha).', 'Elegí «Agregar a inicio».', 'Tocá «Agregar».'],
      },
      'macos-safari': {
        title: 'En Safari para Mac',
        steps: ['Abrí el menú Archivo.', 'Elegí «Agregar al Dock».', 'Confirmá con «Agregar».'],
      },
      android: {
        title: 'En Android',
        steps: ['Tocá el menú ⋮ de Chrome.', 'Elegí «Instalar app» o «Agregar a la pantalla principal».', 'Confirmá con «Instalar».'],
      },
      'desktop-chromium': {
        title: 'En la computadora',
        steps: ['Buscá el ícono de instalar a la derecha de la barra de direcciones.', 'Hacé clic en «Instalar».'],
      },
      unsupported: {
        title: 'Tu navegador no permite instalarla',
        steps: ['Abrí esta página en Chrome o Edge (o Safari en iPhone y Mac) para instalarla.', 'Mientras tanto, podés usarla igual desde el navegador.'],
      },
    },
    featuresTitle: 'Qué hace',
    features: [
      { title: 'Cargá como te salga', text: 'A mano, pegando texto o dictando con el micrófono del teclado. Nosotros separamos ingredientes y pasos.' },
      { title: 'Modo cocina', text: 'Un paso por pantalla, letra grande, varios timers a la vez y la pantalla siempre encendida.' },
      { title: 'Escalá sin cuentas', text: 'Por porciones, por tamaño de molde o por lo que te queda en la alacena.' },
      { title: 'Lista de compras', text: 'Sumada, ordenada por comercio y lista para mandar por WhatsApp.' },
      { title: 'Funciona sin señal', text: 'Tu recetario vive en el teléfono y se sincroniza cuando vuelve internet.' },
      { title: 'Privado de verdad', text: 'Compartís por link, PDF/Word o invitando colaboradores. Nada más.' },
    ],
    footer: 'Recetario · hecho para cocinar con una mano.',
  },
  home: {
    title: 'Mi recetario',
    empty: 'Todavía no hay recetas. Muy pronto vas a poder cargar la primera.',
    installLink: 'Cómo instalar la app',
  },
  notFound: {
    title: 'No encontramos esta página',
    back: 'Volver al inicio',
  },
} as const;

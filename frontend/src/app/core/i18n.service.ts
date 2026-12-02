import { Injectable, computed, effect, signal } from '@angular/core';

import { setDateLocale } from './date.util';

export type AppLanguage = 'es' | 'en';

const STORAGE_KEY = 'tandem.language';

const EN: Record<string, string> = {
  // Navegación y shell
  Agenda: 'Agenda',
  Calendario: 'Calendar',
  Gastos: 'Expenses',
  Compra: 'Shopping',
  Ajustes: 'Settings',
  'Nuevo evento': 'New event',
  'Crear evento': 'Create event',
  'Crear lista de la compra': 'Create shopping list',
  'Añadir movimiento': 'Add transaction',
  'Saltar al contenido': 'Skip to content',
  'Tandem, ir a la agenda': 'Tandem, go to agenda',
  'Navegación principal': 'Main navigation',
  'Abrir ajustes': 'Open settings',
  'Tema automático': 'Automatic theme',
  'Tema oscuro': 'Dark theme',
  'Tema claro': 'Light theme',
  'Tema de la aplicación': 'App theme',
  'Nuestro espacio': 'Our space',
  Miembros: 'Members',
  'Sin conexión · viendo datos guardados': 'Offline · showing saved data',
  'Sincronizando cambios…': 'Syncing changes…',
  'cambio pendiente': 'pending change',
  'cambios pendientes': 'pending changes',
  'En directo': 'Live',
  'Sin conexión': 'Offline',
  'Cerrar aviso': 'Dismiss notification',

  // Login
  'Para todos': 'For everyone',
  'Vuestro día a día, en sintonía.': 'Your everyday life, in sync.',
  'Citas, medicación y planes compartidos. Cada uno con su estado, todos con la misma agenda.':
    'Appointments, medication and shared plans. Each person with their own status, everyone on the same agenda.',
  '2 pendientes': '2 pending',
  'Medicación de la mañana': 'Morning medication',
  'Revisión en el centro de salud': 'Health centre appointment',
  'Cena compartida': 'Shared dinner',
  'Bienvenido de nuevo': 'Welcome back',
  'Entrar en Tandem': 'Sign in to Tandem',
  'La agenda privada de los dos, siempre a mano.':
    'Your shared private agenda, always at hand.',
  'Usuario o email': 'Username or email',
  'Escribe tu usuario.': 'Enter your username.',
  'Escribe tu contraseña.': 'Enter your password.',
  Contraseña: 'Password',
  'Tu contraseña': 'Your password',
  'Ocultar contraseña': 'Hide password',
  'Mostrar contraseña': 'Show password',
  'Recordarme en este dispositivo': 'Remember me on this device',
  'Así no tendrás que entrar cada vez.': 'So you do not have to sign in every time.',
  'Entrando…': 'Signing in…',
  Entrar: 'Sign in',
  '¿Te han invitado?': 'Been invited?',
  'Unirme con un código': 'Join with a code',
  'No se pudo iniciar sesión.': 'Could not sign in.',

  // Registro
  'Un espacio para todos': 'A space for everyone',
  'La misma agenda. Todas las miradas.': 'One shared agenda. Everyone in sync.',
  'Cuando alguien completa una cita o pospone un aviso, el resto lo ve al instante. Sin grupos, sin ruido y sin perder detalle.':
    'When someone completes an event or snoozes a reminder, everyone else sees it instantly. No noise, no lost details.',
  'Estados individuales dentro de cada evento': 'Individual status for each event',
  'Avisos push en vuestros móviles': 'Push notifications on your phones',
  'Cambios sincronizados al momento': 'Changes synced instantly',
  Invitación: 'Invitation',
  'Unirme a Tandem': 'Join Tandem',
  'Pide el código de 8 caracteres a la persona que ya tiene el espacio.':
    'Ask the person who already has the space for the 8-character code.',
  'Código de invitación': 'Invite code',
  'Introduce el código que te han pasado.': 'Enter the code you were given.',
  'Tu nombre': 'Your name',
  'Cómo quieres aparecer': 'How you want to appear',
  Usuario: 'Username',
  tu_usuario: 'your_username',
  'Solo letras, números, guiones o guiones bajos.':
    'Only letters, numbers, hyphens or underscores.',
  'Mínimo 8 caracteres': 'At least 8 characters',
  'Usa al menos 8 caracteres.': 'Use at least 8 characters.',
  'Podrás entrar sin escribir la contraseña.':
    'You can sign in without typing your password.',
  'Creando cuenta…': 'Creating account…',
  Unirme: 'Join',
  '¿Ya tienes cuenta?': 'Already have an account?',
  'Ese nombre de usuario ya existe.': 'That username already exists.',
  'Usa solo letras, números, guiones o guiones bajos.':
    'Use only letters, numbers, hyphens or underscores.',
  'No se pudo crear la cuenta.': 'Could not create the account.',
  'Elige un nombre de usuario': 'Choose a username',
  'Crear cuenta': 'Create account',

  // Ajustes
  'Tu cuenta': 'Your account',
  'Perfil, espacio compartido, tema y notificaciones.':
    'Profile, shared space, theme and notifications.',
  'Subiendo…': 'Uploading…',
  'Cambiar foto': 'Change photo',
  'Subir foto': 'Upload photo',
  'Quitar foto': 'Remove photo',
  'JPG, PNG o WebP · máximo 5 MB. Se recorta en cuadrado.':
    'JPG, PNG or WebP · max 5 MB. Cropped to a square.',
  'Nombre visible': 'Display name',
  'Escribe tu nombre.': 'Enter your name.',
  'Color de tu avatar': 'Avatar color',
  'Elegir color': 'Choose color',
  'Zona horaria': 'Time zone',
  'Guardar cambios': 'Save changes',
  'Guardando…': 'Saving…',
  'Compartido por todas las personas del espacio.': 'Shared by everyone in this space.',
  'Compártelo solo con quien quieras invitar.':
    'Share it only with people you want to invite.',
  Copiar: 'Copy',
  Copiado: 'Copied',
  Renovar: 'Renew',
  'En el espacio': 'In this space',
  Tú: 'You',
  'Etiquetas de gastos': 'Expense tags',
  'Nombre y color para clasificar los movimientos de los sobres.':
    'Name and color to classify envelope transactions.',
  'Las etiquetas son compartidas. Puedes crear, editar o borrar las que no estén en uso.':
    'Tags are shared. You can create, edit or delete ones that are not in use.',
  'Gestionar etiquetas': 'Manage tags',
  Idioma: 'Language',
  'El idioma se guarda en tu perfil.': 'The language is saved in your profile.',
  'Idioma de la aplicación': 'App language',
  Español: 'Spanish',
  English: 'English',
  'Idioma actualizado': 'Language updated',
  'No se pudo cambiar el idioma.': 'Could not change the language.',
  Apariencia: 'Appearance',
  'El tema se guarda en este dispositivo.': 'The theme is saved on this device.',
  Auto: 'Auto',
  Claro: 'Light',
  Oscuro: 'Dark',
  Notificaciones: 'Notifications',
  'Avisos push nativos, sin Firebase ni terceros.':
    'Native push notifications, no Firebase or third parties.',
  'Sin activar': 'Not enabled',
  'Permiso concedido, falta activar': 'Permission granted, not enabled yet',
  'Bloqueadas por el navegador': 'Blocked by the browser',
  'Activadas en este dispositivo': 'Enabled on this device',
  'No disponible en este navegador': 'Not available in this browser',
  'Procesando…': 'Processing…',
  'En iPhone, instala primero Tandem en la pantalla de inicio y abre la app desde ahí. Las notificaciones web solo funcionan en modo app instalada (iOS 16.4 o superior) y sobre HTTPS.':
    'On iPhone, first install Tandem from the Home Screen and open the app from there. Web notifications only work in installed app mode (iOS 16.4 or later) and over HTTPS.',
  'Has bloqueado las notificaciones. Actívalas desde los ajustes del navegador o del sistema para este sitio y vuelve a intentarlo.':
    'You have blocked notifications. Enable them for this site in your browser or system settings and try again.',
  'Activar notificaciones': 'Enable notifications',
  Probar: 'Test',
  'Desactivar en este dispositivo': 'Disable on this device',
  'Instala Tandem en este dispositivo': 'Install Tandem on this device',
  'Se abre a pantalla completa y las notificaciones funcionan mejor.':
    'Opens full screen and notifications work better.',
  Instalar: 'Install',
  'Para instalar en iPhone': 'To install on iPhone',
  'Abre esta página en Safari, toca Compartir y elige “Añadir a pantalla de inicio”.':
    'Open this page in Safari, tap Share and choose “Add to Home Screen”.',
  'Tandem está instalada como app.': 'Tandem is installed as an app.',
  Cuenta: 'Account',
  'Sesión y seguridad de este dispositivo.': 'Session and security on this device.',
  'Tandem guarda la sesión con un refresh token de larga duración para que no tengas que entrar cada vez. Al cerrar sesión se elimina de este dispositivo.':
    'Tandem keeps you signed in with a long-lived refresh token so you do not have to sign in every time. Signing out removes it from this device.',
  'Cambiar contraseña': 'Change password',
  'Contraseña actual': 'Current password',
  'Nueva contraseña': 'New password',
  'Mínimo 8 caracteres.': 'At least 8 characters.',
  'Repetir nueva contraseña': 'Repeat new password',
  'Cambiando…': 'Changing…',
  'Cerrar sesión': 'Sign out',
  'Tandem · Hecho para compartir': 'Tandem · Made for sharing',
  'La nueva contraseña no coincide en los dos campos.':
    'The new passwords do not match.',
  'Contraseña actualizada': 'Password updated',
  'No se pudo cambiar la contraseña.': 'Could not change the password.',
  'Notificación de prueba enviada': 'Test notification sent',
  'No hay dispositivos suscritos': 'No subscribed devices',
  'Código copiado': 'Code copied',
  'Crear un código nuevo': 'Create a new code',
  'El código anterior dejará de funcionar. No afecta a las personas que ya están dentro.':
    'The previous code will stop working. It does not affect people who are already in.',
  'Crear código': 'Create code',
  'Código de invitación renovado': 'Invite code renewed',
  'Tendrás que volver a introducir tus credenciales en este dispositivo.':
    'You will need to enter your credentials again on this device.',
  'Perfil actualizado': 'Profile updated',
  'Elige un archivo de imagen.': 'Choose an image file.',
  'La imagen no puede superar 5 MB.': 'The image cannot exceed 5 MB.',
  'Avatar actualizado': 'Avatar updated',
  'No se pudo subir el avatar.': 'Could not upload the avatar.',
  'Avatar eliminado': 'Avatar removed',
  'No se pudo quitar el avatar.': 'Could not remove the avatar.',
  'Notificaciones activadas': 'Notifications enabled',
  'No se pudieron activar los avisos.': 'Could not enable notifications.',
  'Notificaciones desactivadas en este dispositivo':
    'Notifications disabled on this device',
  'Tandem instalada': 'Tandem installed',

  // Agenda / calendario
  'Vuestra agenda': 'Your agenda',
  evento: 'event',
  eventos: 'events',
  'Todo tranquilo por aquí': 'All quiet here',
  'Actualizar agenda': 'Refresh agenda',
  Actualizar: 'Refresh',
  'Filtrar agenda': 'Filter agenda',
  'Próximos': 'Upcoming',
  'Pospuestos': 'Snoozed',
  'Completados': 'Completed',
  Todos: 'All',
  'Cargando agenda': 'Loading agenda',
  Reintentar: 'Retry',
  'Nada completado todavía': 'Nothing completed yet',
  'No hay eventos aquí': 'No events here',
  'Cuando pospongas un aviso aparecerá en esta lista.':
    'When you snooze a reminder it will appear in this list.',
  'Crea una cita, una toma de medicación o un plan para los dos.':
    'Create an appointment, a medication dose or a plan for everyone.',
  'Crear el primero': 'Create the first one',
  'No hay eventos próximos': 'No upcoming events',
  'Crea un evento para empezar': 'Create an event to start',
  Hoy: 'Today',
  Mañana: 'Tomorrow',
  Ayer: 'Yesterday',
  'No se pudo cargar la agenda.': 'Could not load the agenda.',
  'Evento completado': 'Event completed',
  Participantes: 'Participants',
  Volver: 'Back',
  'Vista general': 'Overview',
  'Toca un día para ver el detalle y añadir planes.':
    'Tap a day to see the details and add plans.',
  'Periodo anterior': 'Previous period',
  'Periodo siguiente': 'Next period',
  'Vista del calendario': 'Calendar view',
  Mes: 'Month',
  Semana: 'Week',
  Día: 'Day',
  'Ver día': 'View day',
  'No hay nada este día.': 'Nothing on this day.',
  'Añadir algo': 'Add something',
  'Este día está libre.': 'This day is free.',
  'Crear un evento': 'Create an event',
  'No se pudo cargar el calendario.': 'Could not load the calendar.',
  'Sin conexión · viendo la última agenda guardada':
    'Offline · showing the last saved agenda',

  // Eventos
  'Serie de eventos': 'Event series',
  Crear: 'Create',
  'Volver a la agenda': 'Back to agenda',
  Qué: 'What',
  'Un título claro para que todos sepáis de qué se trata.':
    'A clear title so everyone knows what it is about.',
  Título: 'Title',
  'Ej. Medicación de la mañana': 'E.g. Morning medication',
  'Escribe un título.': 'Enter a title.',
  Tipo: 'Type',
  Medicamento: 'Medication',
  Cita: 'Appointment',
  Otro: 'Other',
  'Descripción': 'Description',
  opcional: 'optional',
  '(opcional)': '(optional)',
  'Detalles, dosis, qué llevar…': 'Details, dose, what to bring…',
  Lugar: 'Location',
  'Centro de salud, farmacia, casa…': 'Health centre, pharmacy, home…',
  Cuándo: 'When',
  'La hora original se mantiene aunque pospongáis un aviso.':
    'The original time stays the same even if you snooze a reminder.',
  'Sin hora concreta.': 'No specific time.',
  'Fecha de inicio': 'Start date',
  'Hora de inicio': 'Start time',
  'Fecha de fin': 'End date',
  'Hora de fin': 'End time',
  'Repetición': 'Repeat',
  'Como el calendario del móvil, pero compartido.':
    'Like your phone calendar, but shared.',
  'Se repite': 'Repeats',
  'No se repite': 'Does not repeat',
  Diario: 'Daily',
  Semanal: 'Weekly',
  Mensual: 'Monthly',
  Anual: 'Yearly',
  Cada: 'Every',
  días: 'days',
  semanas: 'weeks',
  meses: 'months',
  años: 'years',
  'Días de la semana': 'Days of the week',
  'Termina el': 'Ends on',
  'Si lo dejas vacío, la serie continúa.': 'Leave it empty and the series continues.',
  Avisos: 'Reminders',
  'Puedes añadir hasta 5 alertas por evento.':
    'You can add up to 5 alerts per event.',
  'Quitar aviso': 'Remove reminder',
  'Sin avisos. El evento aparecerá igualmente en la agenda.':
    'No reminders. The event will still appear in the agenda.',
  'A la hora': 'At the time',
  '1 hora': '1 hour',
  '2 horas': '2 hours',
  '1 día antes': '1 day before',
  'Minutos antes': 'Minutes before',
  'Minutos antes del aviso personalizado':
    'Minutes before the custom reminder',
  'Hora opcional del aviso personalizado':
    'Optional time for the custom reminder',
  'Añadir aviso': 'Add reminder',
  Quién: 'Who',
  'Todos veréis el evento; cada uno marca su propio estado.':
    'Everyone sees the event; each person marks their own status.',
  Ambos: 'Everyone',
  'Solo yo': 'Only me',
  'Selecciona al menos a una persona.': 'Select at least one person.',
  'Elige al menos a una persona.': 'Choose at least one person.',
  'Revisa los campos marcados.': 'Check the highlighted fields.',
  'Indica la fecha de inicio.': 'Enter the start date.',
  'Indica la hora de inicio.': 'Enter the start time.',
  'Elige al menos un día de la semana.': 'Choose at least one day of the week.',
  'La hora de fin debe ser posterior al inicio.':
    'The end time must be after the start time.',
  'Máximo 5 avisos por evento.': 'Maximum 5 reminders per event.',
  'Indica entre 0 y 10080 minutos (7 días).':
    'Enter between 0 and 10080 minutes (7 days).',
  'Cambios guardados sin conexión. Se enviarán al reconectar.':
    'Changes saved offline. They will be sent when you reconnect.',
  'Evento guardado sin conexión. Se enviará al reconectar.':
    'Event saved offline. It will be sent when you reconnect.',
  'Evento actualizado': 'Event updated',
  'Evento creado': 'Event created',
  'Eliminación pendiente. Se enviará al reconectar.':
    'Deletion pending. It will be sent when you reconnect.',
  'Evento eliminado': 'Event deleted',
  'Se eliminará toda la serie y su historial. No se puede deshacer.':
    'The whole series and its history will be deleted. This cannot be undone.',
  'Se eliminará toda la serie y su historial de estados. Esta acción no se puede deshacer.':
    'The whole series and its status history will be deleted. This action cannot be undone.',
  Evento: 'Event',
  'Eliminar evento': 'Delete event',
  Editar: 'Edit',
  Eliminar: 'Delete',
  Detalles: 'Details',
  Empieza: 'Starts',
  Termina: 'Ends',
  'Próximas fechas': 'Upcoming dates',
  'en total': 'in total',
  'Sin próximas fechas': 'No upcoming dates',
  'Esta serie ya no tiene ocurrencias futuras.':
    'This series has no future occurrences.',
  'El evento se completará cuando todos lo marquéis. Hasta entonces queda en curso.':
    'The event will be completed when everyone marks it. Until then it stays in progress.',
  'Sin avisos configurados.': 'No reminders configured.',
  'Todo el día': 'All day',
  'todo el día': 'all day',
  'No participa': 'Not involved',
  Pendiente: 'Pending',
  'En curso': 'In progress',
  Completado: 'Completed',
  Pospuesto: 'Snoozed',
  'Sin sincronizar': 'Not synced',
  'Pendiente de sincronizar': 'Waiting to sync',
  'Estado de cada persona': "Everyone's status",
  Posponer: 'Snooze',
  Desmarcar: 'Unmark',
  'Marcar como completado': 'Mark as completed',
  Completar: 'Complete',
  'Evento no encontrado.': 'Event not found.',
  'Marcado como completado': 'Marked as completed',
  'Vuelve a estar pendiente': 'Back to pending',
  'Guardado sin conexión. Se enviará al reconectar.':
    'Saved offline. It will be sent when you reconnect.',
  'No se pudo cargar el evento.': 'Could not load the event.',
  'No se pudo guardar el evento.': 'Could not save the event.',

  // Posponer
  Recordatorio: 'Reminder',
  'Otra hora': 'Another time',
  'Un momento': 'A moment',
  'Media hora': 'Half an hour',
  'Más tarde': 'Later',
  'Con calma': 'Take your time',
  'Se creará un aviso a esa hora sin cambiar la hora original del evento.':
    'A reminder will be created for that time without changing the original event time.',
  'Pospuesto hasta las': 'Snoozed until',
  'Pospuesto sin conexión. Se avisará al reconectar.':
    'Snoozed offline. It will notify you when you reconnect.',
  'Elige una hora futura.': 'Choose a future time.',

  // Gastos
  'Dinero compartido': 'Shared money',
  'Sobres para guardar dinero por objetivos. Ingresos menos gastos, siempre a la vista.':
    'Envelopes to save money for goals. Income minus expenses, always visible.',
  Total: 'Total',
  'Cuentas de gastos': 'Expense accounts',
  'Nueva cuenta de gastos': 'New expense account',
  Nueva: 'New',
  'Nueva cuenta': 'New account',
  'Crea tu primer sobre': 'Create your first envelope',
  'Un sobre es una cuenta de gastos: por ejemplo Ocio, Gasolina o Vacaciones. Dentro apuntáis ingresos y gastos.':
    'An envelope is an expense account: for example Fun, Fuel or Holidays. Add income and expenses inside.',
  'Queda en': 'Left in',
  movimiento: 'transaction',
  movimientos: 'transactions',
  Ingresos: 'Income',
  Etiquetas: 'Tags',
  Movimientos: 'Transactions',
  'Los gastos se ven en rojo y los ingresos en verde.':
    'Expenses are red and income is green.',
  'Movimientos de la cuenta': 'Account transactions',
  'Todavía no hay movimientos': 'No transactions yet',
  'Añade el primer ingreso o gasto de este sobre.':
    'Add the first income or expense to this envelope.',
  'Editar sobre': 'Edit envelope',
  'Nuevo sobre': 'New envelope',
  'Cuenta de gastos': 'Expense account',
  'Nombre de la cuenta': 'Account name',
  'Ocio, Gasolina, Vacaciones…': 'Fun, Fuel, Holidays…',
  'Escribe un nombre.': 'Enter a name.',
  Color: 'Color',
  'Eliminar cuenta': 'Delete account',
  Guardar: 'Save',
  'Editar movimiento': 'Edit transaction',
  'Nuevo movimiento': 'New transaction',
  'Corrige el movimiento': 'Edit the transaction',
  'Añade a': 'Add to',
  'Tipo de movimiento': 'Transaction type',
  Gasto: 'Expense',
  Ingreso: 'Income',
  Etiqueta: 'Tag',
  Gestionar: 'Manage',
  Fecha: 'Date',
  'Cena, gasolina, regalo…': 'Dinner, fuel, gift…',
  'Nombre y color para clasificar cada movimiento.':
    'Name and color to classify each transaction.',
  'Eliminar etiqueta': 'Delete tag',
  'Nueva etiqueta': 'New tag',
  'Editar etiqueta': 'Edit tag',
  'Añadir etiqueta': 'Add tag',
  'Guardar etiqueta': 'Save tag',
  'Nombre de la etiqueta': 'Tag name',
  'Cancelar edición': 'Cancel editing',
  'Cuenta actualizada': 'Account updated',
  'Cuenta creada': 'Account created',
  'Cuenta eliminada': 'Account deleted',
  'Movimiento actualizado': 'Transaction updated',
  'Movimiento añadido': 'Transaction added',
  'Movimiento eliminado': 'Transaction deleted',
  'Etiqueta actualizada': 'Tag updated',
  'Etiqueta creada': 'Tag created',
  'Etiqueta eliminada': 'Tag deleted',
  'Escribe una cantidad válida, por ejemplo 32,13.':
    'Enter a valid amount, for example 32.13.',
  'Elige una etiqueta.': 'Choose a tag.',
  'Crea primero una etiqueta': 'Create a tag first',
  'No se pudieron cargar las cuentas.': 'Could not load the accounts.',
  'No se pudieron cargar los movimientos.': 'Could not load the transactions.',
  'No se pudo guardar la cuenta.': 'Could not save the account.',
  'No se pudo guardar el movimiento.': 'Could not save the transaction.',
  'No se pudo guardar la etiqueta.': 'Could not save the tag.',
  'Mantén pulsada una cuenta o un movimiento para editar. Desliza un movimiento para borrarlo.':
    'Long-press an account or transaction to edit. Swipe a transaction to delete it.',
  'Mantén pulsado para editar o desliza para borrar':
    'Long-press to edit or swipe to delete',
  Producto: 'Product',
  'Plantillas de compra': 'Shopping templates',
  'No puedes borrar una etiqueta que ya tiene movimientos.':
    'You cannot delete a tag that already has transactions.',
  Comida: 'Food',
  Transporte: 'Transport',
  Ocio: 'Fun',
  Casa: 'Home',
  Salud: 'Health',
  Otros: 'Other',
  Mercadona: 'Mercadona',
  Carrefour: 'Carrefour',
  Lidl: 'Lidl',
  Aldi: 'Aldi',
  Dia: 'Dia',
  Eroski: 'Eroski',
  Alcampo: 'Alcampo',
  'Se borrarán también todos los movimientos de «{name}».':
    'All transactions in «{name}» will also be deleted.',
  'Eliminar movimiento': 'Delete transaction',
  '¿Borrar la etiqueta «{name}»?': 'Delete the tag «{name}»?',
  '¿Borrar este {kind} de {amount}?': 'Delete this {kind} of {amount}?',
  gasto: 'expense',
  ingreso: 'income',
  'Código: {code}': 'Code: {code}',
  'No se pudo enviar la prueba.': 'Could not send the test.',
  'Tienes {pending} cambio(s) sin sincronizar. Si cierras sesión ahora se perderán.':
    'You have {pending} unsynced change(s). If you sign out now they will be lost.',
  '¿Borrar «{name}»? No se puede borrar si tiene listas.':
    'Delete «{name}»? It cannot be deleted if it has lists.',
  '¿Borrar la plantilla «{name}»?': 'Delete the template «{name}»?',
  '¿Quitar «{text}» de la lista?': 'Remove «{text}» from the list?',

  // Compra
  'Casa y compra': 'Home & shopping',
  'Listas compartidas, productos tachados y compras cerradas con su ticket.':
    'Shared lists, checked products and closed purchases with their receipt.',
  Plantillas: 'Templates',
  Supermercados: 'Supermarkets',
  'Nueva lista': 'New list',
  'Volver a las listas': 'Back to lists',
  'Lista de la compra': 'Shopping list',
  'Editar lista': 'Edit list',
  Progreso: 'Progress',
  'Todos los productos están cogidos. Ya puedes cerrar la compra y apuntar el importe.':
    'All products are checked. You can close the purchase and enter the amount.',
  'Cerrar compra': 'Close purchase',
  Productos: 'Products',
  'Escribe una línea por producto. Marca el cuadro para tacharlo.':
    'Write one product per line. Check the box to cross it out.',
  'Productos de la lista': 'List products',
  'Productos de la compra': 'Purchase products',
  'Leche, pan, huevos, fruta': 'Milk, bread, eggs, fruit',
  'Quitar producto': 'Remove product',
  'Añadir producto y pulsar Enter…': 'Add product and press Enter…',
  'Añadir producto…': 'Add product…',
  'La lista está vacía': 'The list is empty',
  'Añade el primer producto abajo. Cada línea tendrá su propio checkbox.':
    'Add the first product below. Each line gets its own checkbox.',
  'Listas abiertas': 'Open lists',
  'No hay listas abiertas': 'No open lists',
  'Crea una lista para el próximo súper. Podéis añadir productos y tacharlos entre los dos.':
    'Create a list for the next shop. Add products and check them together.',
  lista: 'list',
  listas: 'lists',
  'en marcha.': 'in progress.',
  'Crear lista': 'Create list',
  'Lista completa': 'List complete',
  'Últimas compras': 'Recent purchases',
  'La más reciente arriba. Desliza para borrar, mantén pulsada para editar.':
    'Newest first. Swipe to delete, long-press to edit.',
  'Todavía no hay compras cerradas': 'No closed purchases yet',
  'Cuando terminéis una lista, cerrad la compra con el importe y quedará aquí.':
    'When a list is done, close the purchase with the amount and it will appear here.',
  productos: 'products',
  producto: 'product',
  'Empezar una lista': 'Start a list',
  Supermercado: 'Supermarket',
  'Importar productos de una plantilla': 'Import products from a template',
  '(uno por línea)': '(one per line)',
  'No importar ninguna': 'Do not import any',
  'Reflejar el gasto en una cuenta': 'Reflect the expense in an account',
  'El importe se restará del saldo del sobre elegido.':
    "The amount will be deducted from the chosen envelope's balance.",
  'Elige una cuenta': 'Choose an account',
  'Eliminar lista': 'Delete list',
  Configuración: 'Settings',
  'Nombre y color para cada supermercado.':
    'Name and color for each supermarket.',
  'Editar supermercado': 'Edit supermarket',
  'Eliminar supermercado': 'Delete supermarket',
  'Nuevo supermercado': 'New supermarket',
  'Nombre del supermercado': 'Supermarket name',
  'Listas de productos reutilizables para no escribir siempre lo mismo.':
    'Reusable product lists so you do not write the same thing every time.',
  'Todavía no hay plantillas. Crea la primera abajo.':
    'No templates yet. Create the first one below.',
  'Nueva plantilla': 'New template',
  'Editar plantilla': 'Edit template',
  'Eliminar plantilla': 'Delete template',
  Nombre: 'Name',
  'Compra semanal, básicos…': 'Weekly shop, basics…',
  'Productos (uno por línea)': 'Products (one per line)',
  'Las plantillas se pueden consultar offline, pero para crearlas o editarlas necesitas conexión.':
    'Templates can be viewed offline, but creating or editing them requires a connection.',
  'Añadir plantilla': 'Add template',
  'Guardar plantilla': 'Save template',
  'Compra cerrada': 'Closed purchase',
  'Foto del ticket': 'Receipt photo',
  'Cambiar foto del ticket': 'Change receipt photo',
  'Podrás añadir la foto cuando vuelva la conexión.':
    'You can add the photo when the connection returns.',
  'Seleccionada:': 'Selected:',
  'Cerrando…': 'Closing…',
  'Ticket de la compra': 'Shopping receipt',
  'Sin foto de ticket.': 'No receipt photo.',
  'Editar importe/foto': 'Edit amount/photo',
  'Eliminar compra': 'Delete purchase',
  'Editar compra': 'Edit purchase',
  'Cuenta asociada actualmente:': 'Currently linked account:',
  'Si ya estaba asociada, se moverá o se quitará de esa cuenta.':
    'If it was already linked, it will be moved or removed from that account.',
  'Quitar foto actual': 'Remove current photo',
  'Añade al menos un producto a la plantilla.':
    'Add at least one product to the template.',
  'Escribe un importe válido.': 'Enter a valid amount.',
  'No se pudo cargar la compra.': 'Could not load shopping.',
  'No se pudo guardar la lista.': 'Could not save the list.',
  'No se pudo cerrar la compra.': 'Could not close the purchase.',
  'No se pudo añadir el producto.': 'Could not add the product.',
  'Lista actualizada': 'List updated',
  'Lista creada': 'List created',
  'Compra actualizada': 'Purchase updated',
  'Supermercado actualizado': 'Supermarket updated',
  'Supermercado creado': 'Supermarket created',
  'Supermercado eliminado': 'Supermarket deleted',
  'Plantilla actualizada': 'Template updated',
  'Plantilla creada': 'Template created',
  'Plantilla eliminada': 'Template deleted',
  Eliminado: 'Deleted',
  'Se borrará la compra y el gasto asociado en la cuenta de gastos.':
    'The purchase and its linked expense in the expense account will be deleted.',
  'Se borrará la lista y todos sus productos.':
    'The list and all its products will be deleted.',
  'No se pudo guardar.': 'Could not save.',
  'No se pudo guardar la plantilla.': 'Could not save the template.',
  'No se pudo actualizar.': 'Could not update.',
  'Necesitas conexión para editar plantillas.':
    'You need a connection to edit templates.',
  'Cargando compra…': 'Loading shopping…',

  // Errores y comunes
  'No se pudo completar la acción.': 'Could not complete the action.',
  'El color debe ser hexadecimal, por ejemplo #0A84FF.':
    'The color must be hexadecimal, for example #0A84FF.',
  'La contraseña actual no es correcta.': 'The current password is not correct.',
  'Escribe un nombre para la etiqueta.': 'Enter a name for the tag.',
  'Ya existe una etiqueta con ese nombre.': 'A tag with that name already exists.',
  'Escribe un nombre para la cuenta.': 'Enter a name for the account.',
  'Ya existe una cuenta con ese nombre.': 'An account with that name already exists.',
  'El aviso debe estar entre 0 y 7 días antes.':
    'The reminder must be between 0 and 7 days before.',
  'No perteneces a ningún espacio compartido.':
    'You do not belong to any shared space.',
  'Todavía no perteneces a ningún espacio.':
    'You do not belong to a shared space yet.',
  'Todas las personas deben pertenecer a tu espacio.':
    'Everyone must belong to your space.',
  'Introduce el código de invitación.': 'Enter the invite code.',
  'Código de invitación no válido.': 'Invalid invite code.',
  'Contraseña actualizada.': 'Password updated.',
  'Notificación enviada.': 'Notification sent.',
  'No hay dispositivos suscritos o Web Push no está configurado.':
    'No subscribed devices or Web Push is not configured.',
  'Adjunta una imagen en el campo avatar.':
    'Attach an image in the avatar field.',
  'El archivo no es una imagen válida.': 'The file is not a valid image.',
  'Clave de idempotencia no válida.': 'Invalid idempotency key.',
  'Cuenta no válida.': 'Invalid account.',
  'El importe debe ser mayor que cero.': 'The amount must be greater than zero.',
  'Elige entre 1 minuto y 7 días.': 'Choose between 1 minute and 7 days.',
  'Elige una cuenta para reflejar el gasto.':
    'Choose an account to reflect the expense.',
  'Elige una cuenta.': 'Choose an account.',
  'Elige una lista.': 'Choose a list.',
  'Etiqueta no válida.': 'Invalid tag.',
  'Hay avisos duplicados.': 'There are duplicate reminders.',
  'Importe no válido.': 'Invalid amount.',
  'Introduce el importe gastado.': 'Enter the amount spent.',
  'La repetición no puede terminar antes de empezar.':
    'The repeat cannot end before it starts.',
  'Lista no válida.': 'Invalid list.',
  'Minutos no válidos.': 'Invalid minutes.',
  'Puedes configurar como máximo 5 avisos por evento.':
    'You can set up to 5 reminders per event.',
  'Supermercado no válido.': 'Invalid supermarket.',
  'Suscripción push incompleta.': 'Incomplete push subscription.',
  'No participas en este evento.': 'You are not participating in this event.',
  'La nueva hora debe estar en el futuro.': 'The new time must be in the future.',
  'Ya existe ese supermercado.': 'That supermarket already exists.',
  'Ya existe una plantilla con ese nombre.': 'A template with that name already exists.',
  'Escribe un producto.': 'Enter a product.',
  'Indica los minutos o la nueva hora del aviso.':
    'Enter the minutes or the new reminder time.',
  'No puedes borrar un supermercado que ya tiene listas.':
    'You cannot delete a supermarket that already has lists.',
  'Esta compra ya está cerrada.': 'This purchase is already closed.',
  'Añade al menos un producto antes de cerrar.':
    'Add at least one product before closing.',
  'Marca todos los productos antes de cerrar la compra.':
    'Check all products before closing the purchase.',
  'La compra todavía no está cerrada.': 'The purchase is not closed yet.',
  'No hay conexión con Tandem. Revisa tu red.':
    'No connection to Tandem. Check your network.',
  'Este evento se ha eliminado sin conexión.': 'This event was deleted offline.',
  'Este evento se sincronizará cuando vuelva la conexión.':
    'This event will sync when the connection returns.',
  'Necesitas conexión para renovar el código de invitación.':
    'You need a connection to renew the invite code.',
  'Producto no encontrado en la caché.': 'Product not found in the cache.',
  'Lista no encontrada en la caché.': 'List not found in the cache.',
  'Compra no encontrada en la caché.': 'Purchase not found in the cache.',
  'Web Push no está configurado en el servidor.':
    'Web Push is not configured on the server.',
  '¿Descartar cambios?': 'Discard changes?',
  'Los cambios de este evento todavía no se han guardado.':
    "This event's changes have not been saved yet.",
  Descartar: 'Discard',
  'Seguir editando': 'Keep editing',
  'Cargando cuentas…': 'Loading accounts…',
  'Cargando…': 'Loading…',
  Cancelar: 'Cancel',
  Cerrar: 'Close',
  Quitar: 'Remove',
  Añadir: 'Add',
  'Sí': 'Yes',
  'No': 'No',
  'Hecho': 'Done',
  'Listo': 'Ready',
  'Nunca': 'Never',
  'Ahora': 'Now',
  'Sin datos': 'No data',
  'Opcional': 'Optional',
  'Máximo': 'Maximum',
  'Mínimo': 'Minimum',
};

@Injectable({ providedIn: 'root' })
export class I18nService {
  private _language = signal<AppLanguage>(this.initialLanguage());
  readonly language = this._language.asReadonly();
  readonly locale = computed(() =>
    this._language() === 'en' ? 'en-GB' : 'es-ES',
  );

  constructor() {
    effect(() => {
      const lang = this._language();
      setDateLocale(this.locale());
      if (typeof document !== 'undefined') {
        document.documentElement.lang = lang;
      }
    });
  }

  setLanguage(language: AppLanguage): void {
    this._language.set(language);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, language);
    }
  }

  useUserLanguage(language: string | null | undefined): void {
    if (language === 'es' || language === 'en') {
      this.setLanguage(language);
    }
  }

  t(source: string, params?: Record<string, string | number>): string {
    const template =
      this._language() === 'en' ? (EN[source] ?? source) : source;
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (_, key: string) =>
      String(params[key] ?? `{${key}}`),
    );
  }

  private initialLanguage(): AppLanguage {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'es' || stored === 'en') return stored;
    }
    if (typeof navigator !== 'undefined' && navigator.language) {
      return navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en';
    }
    return 'es';
  }
}

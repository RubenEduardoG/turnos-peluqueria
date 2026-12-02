// Configuración de K-len. Es lo único que cambia entre ambientes.
// La clave "anon" de Supabase es pública por diseño: la seguridad está en la
// base (RLS y funciones). NUNCA pongas acá la clave service_role.
window.KLEN_CONFIG = {
  SUPABASE_URL: 'https://vlhjzetxzeboukvasidg.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_dGpVyYmpYSOPIc2iXwVyuw_sybBOQxy',
  // Dirección pública de la app, sin barra final (para enlaces y emails)
  APP_URL: 'https://k-len.pages.dev',
  // Clave pública VAPID para notificaciones (la privada va sólo en la Edge Function)
  VAPID_PUBLIC_KEY: '',
  // Bucket de Storage con las fotos de los negocios
  BUCKET: 'negocios',
  // Email de contacto (aparece en privacidad y en eliminar cuenta; lo pide Google Play)
  CONTACTO_EMAIL: 'rubengutierrez3@hotmail.com',
  ZONA_HORARIA: 'America/Argentina/Buenos_Aires'
};

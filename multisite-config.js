/*
 * Activation deliberately disabled in the review branch.
 * After the additive SQL migration and RLS verification in a staging project,
 * configure the Supabase URL and PUBLIC publishable/anon key here.
 * Never put a service-role key in the browser.
 */
window.FLORESQ_MULTISITE_CONFIG = Object.freeze({
  enabled: false,
  url: "",
  publicKey: ""
});

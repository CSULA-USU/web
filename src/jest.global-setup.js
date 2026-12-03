/**
 * Runs the whole suite as a visitor on the East Coast.
 *
 * Event and banner times must be campus (Pacific) time whatever the viewer's own zone. A suite
 * that ran in the developer's zone would pass on a Pacific laptop even if that broke, and Vercel
 * builds in UTC. Set here, before Jest starts its workers, because a test file only gets a copy of
 * `process.env` and assigning TZ there changes nothing.
 */
module.exports = async () => {
  process.env.TZ = 'America/New_York';
};

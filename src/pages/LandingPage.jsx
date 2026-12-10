import template from '../services/compat/templates/index.html?raw';
import LegacyPage from './LegacyPage.jsx';

const loadPage = () => Promise.all([
  import('../services/compat/js/pages/landing.js'),
  import('../services/compat/js/cursor.js')
]);

export default function LandingPage() {
  return <LegacyPage template={template} bodyClass="pd-page landing-page" loadPage={loadPage} />;
}

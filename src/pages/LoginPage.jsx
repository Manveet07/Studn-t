import template from '../services/compat/templates/login.html?raw';
import LegacyPage from './LegacyPage.jsx';

const loadPage = () => Promise.all([
  import('../services/compat/js/pages/login.js'),
  import('../services/compat/js/cursor.js')
]);

export default function LoginPage() {
  return <LegacyPage template={template} bodyClass="pd-page auth-page" loadPage={loadPage} />;
}

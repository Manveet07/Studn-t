import template from '../services/compat/templates/signup.html?raw';
import LegacyPage from './LegacyPage.jsx';

const loadPage = () => Promise.all([
  import('../services/compat/js/pages/signup.js'),
  import('../services/compat/js/cursor.js')
]);

export default function SignupPage() {
  return <LegacyPage template={template} bodyClass="pd-page auth-page" loadPage={loadPage} />;
}

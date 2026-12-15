import template from '../services/compat/templates/profile.html?raw';
import LegacyPage from './LegacyPage.jsx';

const loadPage = () => Promise.all([
  import('../services/compat/js/transitions.js'),
  import('../services/compat/js/pages/profile.js'),
  import('../services/compat/js/cursor.js')
]);

export default function ProfilePage() {
  return <LegacyPage template={template} bodyClass="pd-page" loadPage={loadPage} />;
}

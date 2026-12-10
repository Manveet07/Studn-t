import template from '../services/compat/templates/dashboard.html?raw';
import LegacyPage from './LegacyPage.jsx';

const loadPage = () => Promise.all([
  import('../services/compat/js/transitions.js'),
  import('../services/compat/js/pages/dashboard.js'),
  import('../services/compat/js/cursor.js')
]);

export default function DashboardPage() {
  return (
    <LegacyPage
      template={template}
      bodyClass="pd-page dashboard-page"
      loadPage={loadPage}
      withSessionDock
    />
  );
}

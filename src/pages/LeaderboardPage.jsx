import template from '../services/compat/templates/leaderboard.html?raw';
import LegacyPage from './LegacyPage.jsx';

const loadPage = () => Promise.all([
  import('../services/compat/js/transitions.js'),
  import('../services/compat/js/pages/leaderboard.js'),
  import('../services/compat/js/cursor.js')
]);

export default function LeaderboardPage() {
  return <LegacyPage template={template} bodyClass="pd-page" loadPage={loadPage} />;
}

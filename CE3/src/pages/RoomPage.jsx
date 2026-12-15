import { useEffect } from 'react';
import RoomApp from '../components/layout/RoomApp.jsx';

export default function RoomPage() {
  useEffect(() => {
    document.body.className = 'sx-room-page';
    return () => {
      document.body.className = '';
    };
  }, []);

  return <RoomApp />;
}

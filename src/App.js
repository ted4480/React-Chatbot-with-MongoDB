import { useState } from 'react';
import Auth from './components/Auth';
import Chat from './components/Chat';
import YouTubeDownload from './components/YouTubeDownload';
import './App.css';

function App() {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('chatapp_user');
      return saved ? JSON.parse(saved) : null;
    } catch { return null; }
  });
  const [activeTab, setActiveTab] = useState('chat');

  const handleLogin = (username, firstName, lastName) => {
    const userData = { username, firstName, lastName };
    localStorage.setItem('chatapp_user', JSON.stringify(userData));
    setUser(userData);
  };

  const handleLogout = () => {
    localStorage.removeItem('chatapp_user');
    setUser(null);
    setActiveTab('chat');
  };

  if (!user) {
    return <Auth onLogin={handleLogin} />;
  }

  return (
    <div className="app-root">
      <nav className="app-tabs">
        <div className="app-tabs-left">
          <button
            className={`app-tab${activeTab === 'chat' ? ' active' : ''}`}
            onClick={() => setActiveTab('chat')}
          >
            💬 Chat
          </button>
          <button
            className={`app-tab${activeTab === 'youtube' ? ' active' : ''}`}
            onClick={() => setActiveTab('youtube')}
          >
            📥 YouTube Channel Download
          </button>
        </div>
        <div className="app-tabs-right">
          <span className="app-user-info">
            {user.firstName} {user.lastName}
          </span>
        </div>
      </nav>

      {activeTab === 'chat' && (
        <Chat username={user.username} firstName={user.firstName} lastName={user.lastName} onLogout={handleLogout} />
      )}
      {activeTab === 'youtube' && (
        <YouTubeDownload username={user.username} />
      )}
    </div>
  );
}

export default App;

import React, { useState, useEffect } from 'react';
import { Camera, Upload, LayoutDashboard, Settings, Activity } from 'lucide-react';
import ImageUpload from './components/ImageUpload';
import WebcamScanner from './components/WebcamScanner';
import Dashboard from './components/Dashboard';

function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [systemStatus, setSystemStatus] = useState('checking');

  useEffect(() => {
    fetch('/api/health')
      .then(res => res.json())
      .then(data => {
        if (data.ml_service === 'online') {
          setSystemStatus('online');
        } else {
          setSystemStatus('degraded');
        }
      })
      .catch(() => setSystemStatus('offline'));
  }, []);

  const tabs = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'upload', label: 'Upload Image', icon: Upload },
    { id: 'webcam', label: 'Live Scanner', icon: Camera },
  ];

  return (
    <div className="min-h-screen bg-slate-900 text-slate-50 flex">
      {/* Sidebar */}
      <aside className="w-64 glass-panel border-r border-slate-700 hidden md:flex flex-col">
        <div className="p-6 border-b border-slate-700">
          <h1 className="text-xl font-bold bg-gradient-to-r from-blue-400 to-indigo-400 bg-clip-text text-transparent flex items-center gap-2">
            <Activity className="text-blue-400" />
            ANPR System
          </h1>
          <div className="mt-2 text-xs flex items-center gap-2">
            <span className="text-slate-400">System Status:</span>
            <span className={`px-2 py-0.5 rounded-full ${
              systemStatus === 'online' ? 'bg-green-500/20 text-green-400' : 
              systemStatus === 'degraded' ? 'bg-yellow-500/20 text-yellow-400' :
              'bg-red-500/20 text-red-400'
            }`}>
              {systemStatus}
            </span>
          </div>
        </div>
        
        <nav className="flex-1 p-4 space-y-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 ${
                  activeTab === tab.id
                    ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                }`}
              >
                <Icon size={20} />
                <span className="font-medium">{tab.label}</span>
              </button>
            );
          })}
        </nav>
        
        <div className="p-4 border-t border-slate-700 text-xs text-slate-500 text-center">
          v1.0.0 (CPU Mode)
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col h-screen overflow-hidden">
        {/* Mobile Header */}
        <header className="md:hidden glass-panel border-b border-slate-700 p-4 flex justify-between items-center z-10">
          <h1 className="text-lg font-bold bg-gradient-to-r from-blue-400 to-indigo-400 bg-clip-text text-transparent">
            ANPR System
          </h1>
          <div className="flex gap-2">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`p-2 rounded-lg ${
                    activeTab === tab.id ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  <Icon size={20} />
                </button>
              );
            })}
          </div>
        </header>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-4 md:p-8">
          <div className="max-w-6xl mx-auto space-y-6">
            {/* Page Header */}
            <div className="mb-8">
              <h2 className="text-2xl font-bold text-slate-100">
                {tabs.find(t => t.id === activeTab)?.label}
              </h2>
              <p className="text-slate-400 mt-1">
                {activeTab === 'dashboard' && 'Real-time analytics and parking status.'}
                {activeTab === 'upload' && 'Upload a static image for plate detection.'}
                {activeTab === 'webcam' && 'Live inference from your camera feed.'}
              </p>
            </div>

            {/* Tab Content */}
            <div className="glass-panel rounded-2xl p-6 shadow-2xl">
              {activeTab === 'dashboard' && <Dashboard />}
              {activeTab === 'upload' && <ImageUpload />}
              {activeTab === 'webcam' && <WebcamScanner />}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;

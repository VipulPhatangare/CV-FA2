import React, { useState, useEffect } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  PointElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js';
import { Bar, Line } from 'react-chartjs-2';
import { Car, Clock, Hash, CheckCircle } from 'lucide-react';

ChartJS.register(CategoryScale, LinearScale, BarElement, LineElement, PointElement, Title, Tooltip, Legend);

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [trainingMetrics, setTrainingMetrics] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchStats = async () => {
    try {
      const [summaryRes, fullRes, trainingRes] = await Promise.all([
        fetch('/api/analytics/summary'),
        fetch('/api/analytics'),
        fetch('/api/analytics/training')
      ]);
      const summaryData = await summaryRes.json();
      const fullData = await fullRes.json();
      const trainingData = await trainingRes.json();
      
      setStats({ ...summaryData, full: fullData });
      if (!trainingData.error) {
        setTrainingMetrics(trainingData);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
    const interval = setInterval(fetchStats, 10000);
    return () => clearInterval(interval);
  }, []);

  if (loading) {
    return <div className="animate-pulse flex space-x-4">
      <div className="flex-1 space-y-4 py-1">
        <div className="h-4 bg-slate-700 rounded w-3/4"></div>
        <div className="space-y-2">
          <div className="h-4 bg-slate-700 rounded"></div>
          <div className="h-4 bg-slate-700 rounded w-5/6"></div>
        </div>
      </div>
    </div>;
  }

  const statCards = [
    { label: 'Total Detections', value: stats?.total_detections || 0, icon: Hash, color: 'text-blue-400', bg: 'bg-blue-400/10' },
    { label: 'Detections Today', value: stats?.detections_today || 0, icon: Car, color: 'text-green-400', bg: 'bg-green-400/10' },
    { label: 'Unique Plates', value: stats?.unique_plates || 0, icon: CheckCircle, color: 'text-purple-400', bg: 'bg-purple-400/10' },
    { label: 'Avg Process Time', value: `${stats?.avg_processing_ms || 0} ms`, icon: Clock, color: 'text-orange-400', bg: 'bg-orange-400/10' },
  ];

  return (
    <div className="space-y-6">
      {/* Stat Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((card, i) => {
          const Icon = card.icon;
          return (
            <div key={i} className="bg-slate-800/50 rounded-xl p-6 border border-slate-700/50 hover:bg-slate-800 transition-colors">
              <div className="flex items-center gap-4">
                <div className={`p-3 rounded-lg ${card.bg}`}>
                  <Icon className={card.color} size={24} />
                </div>
                <div>
                  <p className="text-slate-400 text-sm font-medium">{card.label}</p>
                  <p className="text-2xl font-bold text-slate-100 mt-1">{card.value}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Case Study Details & Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Traffic Per Hour Chart */}
        <div className="bg-slate-800/50 rounded-xl p-6 border border-slate-700/50 min-h-[300px]">
           <h3 className="text-lg font-bold text-slate-200 border-b border-slate-700 pb-2 mb-4 flex items-center gap-2">
             <span className="bg-blue-500/20 text-blue-400 p-1.5 rounded-lg">📈</span>
             Traffic per hour
           </h3>
           {stats?.full?.parking?.hourly_counts && stats.full.parking.hourly_counts.length > 0 ? (
             <div className="h-64">
               <Bar 
                 data={{
                   labels: stats.full.parking.hourly_counts.map(d => new Date(d.hour).getHours() + ':00'),
                   datasets: [{
                     label: 'Vehicles',
                     data: stats.full.parking.hourly_counts.map(d => d.count),
                     backgroundColor: 'rgba(59, 130, 246, 0.5)',
                     borderColor: 'rgb(59, 130, 246)',
                     borderWidth: 1,
                     borderRadius: 4
                   }]
                 }}
                 options={{
                   responsive: true,
                   maintainAspectRatio: false,
                   plugins: { legend: { display: false } },
                   scales: {
                     y: { beginAtZero: true, grid: { color: 'rgba(255, 255, 255, 0.1)' } },
                     x: { grid: { display: false } }
                   }
                 }}
               />
             </div>
           ) : (
             <div className="h-64 flex items-center justify-center text-slate-400">
               <p>Wait for more data to generate chart.</p>
             </div>
           )}
        </div>

        {/* Zone Popularity & Logic */}
        <div className="bg-slate-800/50 rounded-xl p-6 border border-slate-700/50">
          <h3 className="text-lg font-bold text-slate-200 border-b border-slate-700 pb-2 mb-4 flex items-center gap-2">
            <span className="bg-purple-500/20 text-purple-400 p-1.5 rounded-lg">🅿️</span>
            Parking Zone Popularity
          </h3>
          
          {stats?.full?.parking?.zone_popularity && stats.full.parking.zone_popularity.length > 0 ? (
            <div className="space-y-4">
              {stats.full.parking.zone_popularity.map((z, idx) => (
                <div key={idx}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-slate-300 font-medium">{z.zone}</span>
                    <span className="text-blue-400 font-bold">{z.count} vehicles</span>
                  </div>
                  <div className="w-full bg-slate-700 rounded-full h-2">
                    <div 
                      className="bg-blue-500 h-2 rounded-full" 
                      style={{ width: `${Math.min((z.count / Math.max(...stats.full.parking.zone_popularity.map(x => x.count))) * 100, 100)}%` }}
                    ></div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="h-32 flex items-center justify-center text-slate-400">
              <p>No parking zone data available yet.</p>
            </div>
          )}

          <div className="mt-6 pt-4 border-t border-slate-700/50 space-y-2 text-sm text-slate-400">
             <p><strong className="text-slate-300">Duplicate Detection:</strong> Using MD5 Hashing + Levenshtein distance to prevent double-counting.</p>
             <p><strong className="text-slate-300">Avg Duration:</strong> {stats?.full?.parking?.avg_duration_minutes || 0} minutes per vehicle.</p>
          </div>
        </div>
      </div>

      {/* Model Training Metrics */}
      {trainingMetrics && trainingMetrics.epochs && (
        <div className="bg-slate-800/50 rounded-xl p-6 border border-slate-700/50">
          <h3 className="text-lg font-bold text-slate-200 border-b border-slate-700 pb-2 mb-4 flex items-center gap-2">
            <span className="bg-blue-500/20 text-blue-400 p-1.5 rounded-lg">⚙️</span>
            CRNN Model Training Metrics
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="h-64">
              <h4 className="text-sm text-slate-400 mb-2 text-center">CTC Loss over Epochs</h4>
              <Line 
                data={{
                  labels: trainingMetrics.epochs,
                  datasets: [{
                    label: 'CTC Loss',
                    data: trainingMetrics.loss,
                    borderColor: 'rgb(248, 113, 113)',
                    backgroundColor: 'rgba(248, 113, 113, 0.5)',
                    tension: 0.3
                  }]
                }}
                options={{ responsive: true, maintainAspectRatio: false }}
              />
            </div>
            <div className="h-64">
              <h4 className="text-sm text-slate-400 mb-2 text-center">Character & Plate Accuracy (%)</h4>
              <Line 
                data={{
                  labels: trainingMetrics.epochs,
                  datasets: [
                    {
                      label: 'Character Accuracy',
                      data: trainingMetrics.char_accuracy,
                      borderColor: 'rgb(74, 222, 128)',
                      backgroundColor: 'rgba(74, 222, 128, 0.5)',
                      tension: 0.3
                    },
                    {
                      label: 'Plate Accuracy',
                      data: trainingMetrics.plate_accuracy,
                      borderColor: 'rgb(96, 165, 250)',
                      backgroundColor: 'rgba(96, 165, 250, 0.5)',
                      tension: 0.3
                    }
                  ]
                }}
                options={{ responsive: true, maintainAspectRatio: false }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Recent Activity List */}
      <div className="bg-slate-800/50 rounded-xl p-6 border border-slate-700/50 flex flex-col max-h-[400px]">
        <h3 className="text-lg font-medium text-slate-200 mb-4">Recent Detections</h3>
        <div className="overflow-y-auto flex-1 space-y-3 pr-2">
          <RecentActivityList />
        </div>
      </div>
    </div>
  );
}

function RecentActivityList() {
  const [history, setHistory] = useState([]);

  useEffect(() => {
    fetch('/api/detection/history?limit=10')
      .then(r => r.json())
      .then(data => setHistory(data))
      .catch(console.error);
  }, []);

  if (!history.length) return <p className="text-slate-400 text-center py-4">No recent detections</p>;

  return history.map((item, i) => (
    <div key={i} className="bg-slate-900/50 rounded-lg p-4 flex justify-between items-center border border-slate-700/30">
      <div>
        <div className="flex gap-2 items-center mb-1">
          <span className="font-mono text-blue-400 font-bold tracking-wider">
            {item.detections?.[0]?.plate_text || 'UNKNOWN'}
          </span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-slate-700 text-slate-300">
            {item.source}
          </span>
        </div>
        <div className="text-xs text-slate-500">
          {new Date(item.createdAt).toLocaleString()} • {item.processingTimeMs}ms
        </div>
      </div>
      <div className="text-right">
        <div className="text-sm text-green-400 font-medium">
          {Math.round((item.detections?.[0]?.confidence || 0) * 100)}% Conf
        </div>
      </div>
    </div>
  ));
}

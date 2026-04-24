import React, { useRef, useState, useCallback, useEffect } from 'react';
import Webcam from 'react-webcam';
import { Camera, StopCircle, RefreshCw } from 'lucide-react';

export default function WebcamScanner() {
  const webcamRef = useRef(null);
  const wsRef = useRef(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [results, setResults] = useState([]);
  const [status, setStatus] = useState('Disconnected');
  const [error, setError] = useState(null);

  const connectWebSocket = useCallback(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/stream`;
    
    const ws = new WebSocket(wsUrl);
    
    ws.onopen = () => {
      setStatus('Connected');
      setError(null);
    };
    
    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.success && data.detections && data.detections.length > 0) {
          // Keep only recent detections for the feed
          setResults(prev => {
            const newRes = [...data.detections, ...prev];
            // Deduplicate by plate text in the UI feed
            const unique = [];
            const seen = new Set();
            for (const item of newRes) {
              if (!seen.has(item.plate_text)) {
                seen.add(item.plate_text);
                unique.push(item);
              }
            }
            return unique.slice(0, 5); // Keep last 5
          });
        }
      } catch (e) {
        console.error('WebSocket parse error', e);
      }
    };
    
    ws.onclose = () => {
      setStatus('Disconnected');
      setIsStreaming(false);
    };
    
    ws.onerror = () => {
      setStatus('Error');
      setError('WebSocket connection failed. Ensure backend is running.');
      setIsStreaming(false);
    };
    
    wsRef.current = ws;
  }, []);

  useEffect(() => {
    connectWebSocket();
    return () => {
      if (wsRef.current) wsRef.current.close();
    };
  }, [connectWebSocket]);

  useEffect(() => {
    let interval;
    if (isStreaming && status === 'Connected') {
      interval = setInterval(() => {
        if (webcamRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
          const imageSrc = webcamRef.current.getScreenshot();
          if (imageSrc) {
            wsRef.current.send(JSON.stringify({ frame: imageSrc }));
          }
        }
      }, 1000); // 1 FPS for CPU processing
    }
    return () => clearInterval(interval);
  }, [isStreaming, status]);

  const toggleStream = () => {
    if (isStreaming) {
      setIsStreaming(false);
    } else {
      if (status !== 'Connected') {
        connectWebSocket();
      }
      setIsStreaming(true);
      setResults([]);
    }
  };

  return (
    <div className="flex flex-col lg:flex-row gap-8">
      {/* Camera Area */}
      <div className="w-full lg:w-3/5 space-y-4">
        <div className="bg-slate-900 rounded-xl overflow-hidden border-2 border-slate-700 relative aspect-video">
          <Webcam
            audio={false}
            ref={webcamRef}
            screenshotFormat="image/jpeg"
            videoConstraints={{ facingMode: 'environment' }}
            className="w-full h-full object-cover"
          />
          
          {/* Overlay Status */}
          <div className="absolute top-4 left-4 flex gap-2">
            <span className={`px-2 py-1 rounded-md text-xs font-bold uppercase ${
              status === 'Connected' ? 'bg-green-500/80 text-white' : 
              status === 'Error' ? 'bg-red-500/80 text-white' : 'bg-yellow-500/80 text-black'
            }`}>
              {status}
            </span>
            {isStreaming && (
              <span className="px-2 py-1 rounded-md text-xs font-bold uppercase bg-red-500/80 text-white animate-pulse">
                LIVE
              </span>
            )}
          </div>

          {/* Scanner Overlay UI */}
          {isStreaming && (
            <div className="absolute inset-0 pointer-events-none border-4 border-blue-500/30 m-8 rounded-lg">
              <div className="absolute top-0 left-0 w-8 h-8 border-t-4 border-l-4 border-blue-500 -mt-1 -ml-1"></div>
              <div className="absolute top-0 right-0 w-8 h-8 border-t-4 border-r-4 border-blue-500 -mt-1 -mr-1"></div>
              <div className="absolute bottom-0 left-0 w-8 h-8 border-b-4 border-l-4 border-blue-500 -mb-1 -ml-1"></div>
              <div className="absolute bottom-0 right-0 w-8 h-8 border-b-4 border-r-4 border-blue-500 -mb-1 -mr-1"></div>
            </div>
          )}
        </div>

        <div className="flex gap-4">
          <button
            onClick={toggleStream}
            className={`flex-1 py-3 px-6 rounded-lg font-medium flex items-center justify-center gap-2 transition-all ${
              isStreaming
                ? 'bg-red-600 hover:bg-red-500 text-white'
                : 'bg-blue-600 hover:bg-blue-500 text-white'
            }`}
          >
            {isStreaming ? (
              <><StopCircle size={20} /> Stop Scanner</>
            ) : (
              <><Camera size={20} /> Start Scanner</>
            )}
          </button>
          
          {status !== 'Connected' && !isStreaming && (
            <button 
              onClick={connectWebSocket}
              className="px-4 bg-slate-700 hover:bg-slate-600 rounded-lg text-slate-200"
              title="Reconnect"
            >
              <RefreshCw size={20} />
            </button>
          )}
        </div>
        
        {error && <p className="text-red-400 text-sm text-center">{error}</p>}
      </div>

      {/* Real-time Results Feed */}
      <div className="w-full lg:w-2/5 flex flex-col max-h-[500px]">
        <h3 className="text-lg font-medium text-slate-200 mb-4 flex items-center gap-2">
          <span className="relative flex h-3 w-3">
            {isStreaming && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>}
            <span className={`relative inline-flex rounded-full h-3 w-3 ${isStreaming ? 'bg-blue-500' : 'bg-slate-600'}`}></span>
          </span>
          Live Detections
        </h3>

        <div className="flex-1 overflow-y-auto space-y-3 pr-2">
          {results.length === 0 ? (
            <div className="bg-slate-800/30 border border-slate-700/30 border-dashed rounded-xl p-6 text-center text-slate-500">
              {isStreaming ? 'Scanning for number plates...' : 'Start the scanner to see live results.'}
            </div>
          ) : (
            results.map((det, i) => (
              <div 
                key={`${det.plate_text}-${i}`} 
                className="bg-slate-800 border border-blue-500/30 p-4 rounded-xl shadow-lg animate-in slide-in-from-right-4 fade-in"
              >
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-2xl font-mono font-bold text-white tracking-widest bg-slate-900 px-3 py-1 rounded inline-block border border-slate-700">
                      {det.plate_text}
                    </p>
                    <p className="text-xs text-slate-400 mt-2">
                      Zone: {det.zone}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="bg-green-500/20 text-green-400 font-bold px-2 py-1 rounded text-sm">
                      {Math.round(det.confidence * 100)}%
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

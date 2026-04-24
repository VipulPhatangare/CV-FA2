import React, { useState, useRef } from 'react';
import { UploadCloud, Image as ImageIcon, Loader2 } from 'lucide-react';

export default function ImageUpload() {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const fileInputRef = useRef(null);

  const handleFileChange = (e) => {
    const selected = e.target.files[0];
    if (selected && selected.type.startsWith('image/')) {
      setFile(selected);
      setPreview(URL.createObjectURL(selected));
      setResult(null);
      setError(null);
    }
  };

  const handleUpload = async () => {
    if (!file) return;

    setLoading(true);
    setError(null);

    const formData = new FormData();
    formData.append('image', file);

    try {
      const res = await fetch('/api/detection/upload?cv_stages=true', {
        method: 'POST',
        body: formData,
      });
      
      const data = await res.json();
      
      if (!res.ok) throw new Error(data.error || 'Detection failed');
      
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col lg:flex-row gap-8">
      {/* Upload Area */}
      <div className="w-full lg:w-1/2 flex flex-col gap-4">
        <div 
          className="border-2 border-dashed border-slate-600 hover:border-blue-500 transition-colors rounded-xl bg-slate-800/50 p-8 text-center cursor-pointer flex flex-col items-center justify-center min-h-[300px]"
          onClick={() => fileInputRef.current?.click()}
        >
          {preview ? (
            <img src={preview} alt="Preview" className="max-h-[250px] object-contain rounded-lg shadow-lg" />
          ) : (
            <>
              <div className="bg-slate-700/50 p-4 rounded-full mb-4 text-blue-400">
                <UploadCloud size={40} />
              </div>
              <h3 className="text-lg font-medium text-slate-200">Click to upload an image</h3>
              <p className="text-slate-400 text-sm mt-2">Supports JPG, PNG (Max 20MB)</p>
            </>
          )}
          <input 
            type="file" 
            ref={fileInputRef} 
            onChange={handleFileChange} 
            accept="image/*" 
            className="hidden" 
          />
        </div>

        <button
          onClick={handleUpload}
          disabled={!file || loading}
          className={`py-3 px-6 rounded-lg font-medium flex items-center justify-center gap-2 transition-all ${
            !file || loading 
              ? 'bg-slate-700 text-slate-400 cursor-not-allowed' 
              : 'bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-500/20'
          }`}
        >
          {loading ? (
            <><Loader2 className="animate-spin" size={20} /> Processing via ML Service...</>
          ) : (
            <><ImageIcon size={20} /> Detect Number Plate</>
          )}
        </button>

        {error && (
          <div className="bg-red-500/10 border border-red-500/50 text-red-400 p-4 rounded-lg">
            {error}
          </div>
        )}
      </div>

      {/* Results Area */}
      <div className="w-full lg:w-1/2">
        {result ? (
          <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-6 h-full">
            <h3 className="text-lg font-medium text-slate-200 mb-4 flex justify-between items-center">
              Detection Results
              <span className="text-xs bg-slate-700 text-slate-300 px-2 py-1 rounded-full">
                {result.processing_time_ms} ms
              </span>
            </h3>

            {result.detections?.length > 0 ? (
              <div className="space-y-4">
                {result.detections.map((det, i) => (
                  <div key={i} className="bg-slate-900 p-4 rounded-lg border border-blue-500/30 flex items-center justify-between">
                    <div>
                      <p className="text-sm text-slate-400 mb-1">Detected Plate</p>
                      <p className="text-3xl font-mono font-bold text-white tracking-widest">
                        {det.plate_text}
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="text-2xl font-bold text-green-400">
                        {Math.round(det.confidence * 100)}%
                      </div>
                      <div className="text-sm text-slate-500">Confidence</div>
                    </div>
                  </div>
                ))}

                <div className="mt-6">
                  <p className="text-sm text-slate-400 mb-2">Annotated Image</p>
                  <img 
                    src={`data:image/jpeg;base64,${result.annotated_image_b64}`} 
                    alt="Annotated" 
                    className="w-full rounded-lg border border-slate-700"
                  />
                </div>
              </div>
            ) : (
              <div className="text-center text-slate-400 py-10">
                No number plates detected in the image.
              </div>
            )}
          </div>
        ) : (
          <div className="bg-slate-800/30 border border-slate-700/30 border-dashed rounded-xl p-6 h-full flex items-center justify-center text-slate-500 text-center">
            Upload an image and run detection<br/>to see results here.
          </div>
        )}
      </div>
    </div>
  );
}

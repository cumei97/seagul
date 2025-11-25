import React, { useState, useEffect, useRef } from 'react';
import { UploadedMedia, MediaType, SubtitleItem, ProcessingState, AnalysisResult, SUPPORTED_LANGUAGES } from './types';
import { transcribeMedia, analyzeTextSegment } from './services/geminiService';
import { generateSRT, downloadFile, formatTime, fileToBase64 } from './utils/helpers';
import { VideoIcon, AudioIcon, DownloadIcon, YouTubeIcon, GlobeIcon, DocumentIcon, ChevronDownIcon, XIcon, PinIcon, LoopIcon, SpeedIcon, SparklesIcon, PlayIcon, PauseIcon, GearIcon } from './components/Icons';
import Player, { PlayerRef } from './components/Player';
import AnalysisPanel from './components/AnalysisPanel';
import { translations, appLanguages, LanguageCode } from './utils/localization';

const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20MB Limit for inline Gemini API
const SPEED_OPTIONS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

const App: React.FC = () => {
  // App Interface Language
  const [uiLang, setUiLang] = useState<LanguageCode>('zh');
  const [showSettings, setShowSettings] = useState(false);
  const t = translations[uiLang];

  const [media, setMedia] = useState<UploadedMedia | null>(null);
  const [subtitles, setSubtitles] = useState<SubtitleItem[]>([]);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [status, setStatus] = useState<ProcessingState>({ status: 'idle', message: '' });
  const [isPlaying, setIsPlaying] = useState(false);
  
  // Controls State
  const [isPinned, setIsPinned] = useState(false); // Pin: disables auto-scroll
  const [isLooping, setIsLooping] = useState(false); // Repeat current segment
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);

  // Subtitle Target Language (Translation)
  const [targetLang, setTargetLang] = useState(SUPPORTED_LANGUAGES[0]);
  const [showLangMenu, setShowLangMenu] = useState(false);

  // Analysis State
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analyzingText, setAnalyzingText] = useState<string>('');
  
  const activeSubtitleRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<PlayerRef>(null);

  // Scroll to active subtitle
  useEffect(() => {
    if (activeSubtitleRef.current && media?.type !== MediaType.PDF && !isPinned) {
      activeSubtitleRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [currentTime, media, isPinned]);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_FILE_SIZE) {
      alert(`File is too large (${(file.size / 1024 / 1024).toFixed(2)}MB). The demo API limit is 20MB. Please try a smaller file or shorter clip.`);
      return;
    }

    let mediaType = MediaType.VIDEO;
    if (file.type.startsWith('audio/')) mediaType = MediaType.AUDIO;
    if (file.type === 'application/pdf') mediaType = MediaType.PDF;

    const objectUrl = URL.createObjectURL(file);

    setMedia({
      type: mediaType,
      url: objectUrl,
      file: file,
      mimeType: file.type,
      name: file.name
    });

    // Reset states
    setIsPlaying(false);
    setIsPinned(false);
    setIsLooping(false);
    setPlaybackSpeed(1.0);

    processFile(file, mediaType);
  };

  const processFile = async (file: File, type: MediaType) => {
    setSubtitles([]);
    setStatus({ status: 'uploading', message: t.processing });
    
    try {
      setStatus({ status: 'processing', message: t.listening });
      const base64 = await fileToBase64(file);
      const generatedSubtitles = await transcribeMedia(base64, file.type, targetLang.name);
      setSubtitles(generatedSubtitles);
      setStatus({ status: 'complete', message: 'Analysis Complete' });
    } catch (error: any) {
      console.error(error);
      setMedia(null); // Reset on error
      setStatus({ status: 'error', message: error.message || 'Failed to process media.' });
      alert(`Error: ${error.message || 'Failed to process file. It might be corrupted or the format is unsupported.'}`);
    }
  };

  // Logic to handle looping a segment
  const handleTimeUpdate = (time: number) => {
    setCurrentTime(time);
    
    if (isLooping && subtitles.length > 0) {
        const currentSub = subtitles.find(s => time >= s.startTime && time <= s.endTime);
        if (currentSub) {
            // If we are nearing the end of the subtitle, loop back
            // Adding a small buffer (0.2s) to prevent glitching at exact boundary
            if (time >= currentSub.endTime - 0.1) {
                playerRef.current?.setStoreTime(currentSub.startTime);
            }
        }
    }
  };

  const handleWordClick = async (word: string, fullSentence: string) => {
    playerRef.current?.pause();
    setIsPlaying(false);
    
    setAnalyzingText(word);
    setIsAnalyzing(true);
    setAnalysis(null);
    try {
      const result = await analyzeTextSegment(word, fullSentence, targetLang.name);
      setAnalysis(result);
    } catch (error) {
      console.error(error);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSentenceClick = async (sub: SubtitleItem) => {
    if (media?.type !== MediaType.PDF) {
        playerRef.current?.setStoreTime(sub.startTime);
        // Do NOT auto-pause if user just clicked to seek, unless they want explanation
    }
    // Just seek logic here mostly, explanations are via "Explain" button or direct click
  };

  const triggerExplanation = async () => {
      // Find current subtitle
      const currentSub = subtitles.find(s => currentTime >= s.startTime && currentTime <= s.endTime);
      
      if (!currentSub) {
          alert("No subtitle found at this position.");
          return;
      }
      
      playerRef.current?.pause();
      setIsPlaying(false);

      setAnalyzingText(currentSub.original);
      setIsAnalyzing(true);
      setAnalysis(null);
      try {
        // Context logic
        const contextIdx = subtitles.findIndex(s => s.id === currentSub.id);
        const prev = subtitles[contextIdx - 1]?.original || '';
        const next = subtitles[contextIdx + 1]?.original || '';
        const context = `${prev} ${currentSub.original} ${next}`;

        const result = await analyzeTextSegment(currentSub.original, context, targetLang.name);
        setAnalysis(result);
      } catch (error) {
        console.error(error);
        alert("Failed to analyze. Please try again.");
      } finally {
        setIsAnalyzing(false);
      }
  };

  const toggleSpeed = () => {
      const idx = SPEED_OPTIONS.indexOf(playbackSpeed);
      const nextIdx = (idx + 1) % SPEED_OPTIONS.length;
      const newSpeed = SPEED_OPTIONS[nextIdx];
      setPlaybackSpeed(newSpeed);
      playerRef.current?.setPlaybackRate(newSpeed);
  };

  const handleExport = () => {
    if (subtitles.length === 0) return;
    const content = generateSRT(subtitles);
    downloadFile(`linguaflow_subs_${Date.now()}.srt`, content);
  };

  const renderSubtitleText = (sub: SubtitleItem) => {
    const words = sub.original.split(' ');
    return (
      <div className="flex flex-wrap gap-1 items-baseline">
        {words.map((word, idx) => (
          <span 
            key={idx}
            onClick={(e) => {
              e.stopPropagation();
              handleWordClick(word, sub.original);
            }}
            className="cursor-pointer hover:bg-lime-200 hover:text-lime-900 rounded px-0.5 transition-colors duration-200"
          >
            {word}
          </span>
        ))}
      </div>
    );
  };

  // --- Views ---

  const renderSettingsModal = () => (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm" onClick={() => setShowSettings(false)}>
          <div className="bg-white rounded-3xl p-6 w-full max-w-sm shadow-2xl m-4" onClick={e => e.stopPropagation()}>
              <div className="flex justify-between items-center mb-6">
                  <h2 className="text-xl font-bold text-slate-900">{t.settings}</h2>
                  <button onClick={() => setShowSettings(false)} className="p-1 rounded-full hover:bg-slate-100">
                      <XIcon className="w-6 h-6 text-slate-400" />
                  </button>
              </div>

              <div className="space-y-6">
                  {/* Interface Language */}
                  <div>
                      <label className="block text-sm font-medium text-slate-500 mb-2">{t.interfaceLang}</label>
                      <div className="grid grid-cols-1 gap-2 max-h-60 overflow-y-auto pr-1">
                          {appLanguages.map(lang => (
                              <button
                                key={lang.code}
                                onClick={() => setUiLang(lang.code)}
                                className={`flex items-center justify-between px-4 py-3 rounded-xl transition-all ${uiLang === lang.code ? 'bg-lime-100 text-lime-900 font-bold border border-lime-200' : 'bg-slate-50 text-slate-700 hover:bg-slate-100'}`}
                              >
                                  <span>{lang.name}</span>
                                  {uiLang === lang.code && <span className="text-lime-600">✓</span>}
                              </button>
                          ))}
                      </div>
                  </div>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-100 text-center">
                  <button onClick={() => setShowSettings(false)} className="w-full py-3 rounded-xl bg-slate-900 text-white font-medium hover:bg-slate-800 transition-colors">
                      {t.close}
                  </button>
              </div>
          </div>
      </div>
  );

  const renderHome = () => (
    <div className="flex flex-col items-center justify-center min-h-[90vh] px-4 animate-fade-in bg-[#fdfdfc] relative">
        {/* Top Bar */}
        <div className="absolute top-4 right-4 z-50">
             <button onClick={() => setShowSettings(true)} className="p-3 rounded-full bg-white shadow hover:bg-slate-50 text-slate-600 transition-all">
                 <GearIcon className="w-6 h-6" />
             </button>
        </div>

        <div className="mb-16 text-center space-y-4 pt-10">
            <h1 className="text-5xl sm:text-7xl font-extrabold text-slate-900 tracking-tight">
                {t.homeTitle.replace('Flow', '')}<span className="text-lime-500">Flow</span>
            </h1>
            <p className="text-xl text-slate-500 max-w-lg mx-auto font-light leading-relaxed">
                {t.homeSubtitle}
            </p>
        </div>

        {/* Target Language Selector */}
        <div className="relative mb-12 z-20">
            <button 
                onClick={() => setShowLangMenu(!showLangMenu)}
                className="flex items-center gap-3 bg-white pl-6 pr-4 py-4 rounded-2xl shadow-sm border border-slate-200 hover:border-lime-400 hover:shadow-md transition-all text-slate-700 font-medium text-lg"
            >
                <div className="bg-lime-100 p-1.5 rounded-lg">
                    <GlobeIcon className="w-5 h-5 text-lime-700" />
                </div>
                <span>{t.target}: <span className="text-slate-900 font-bold">{targetLang.label}</span></span>
                <ChevronDownIcon className="w-5 h-5 text-slate-400 ml-2" />
            </button>
            
            {showLangMenu && (
                <div className="absolute top-full mt-3 w-72 bg-white rounded-2xl shadow-xl border border-slate-100 overflow-hidden py-2 animate-scale-in origin-top">
                    {SUPPORTED_LANGUAGES.map((lang) => (
                        <button
                            key={lang.code}
                            className="w-full text-left px-6 py-3 hover:bg-lime-50 text-slate-700 flex justify-between items-center transition-colors"
                            onClick={() => {
                                setTargetLang(lang);
                                setShowLangMenu(false);
                            }}
                        >
                            <span className="font-medium">{lang.name}</span>
                            {targetLang.code === lang.code && <span className="text-lime-600 font-bold">✓</span>}
                        </button>
                    ))}
                </div>
            )}
        </div>

        {/* Input Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 w-full max-w-5xl px-4">
            {/* Local Video */}
            <label className="flex flex-col items-center justify-center bg-white p-8 rounded-[2rem] border border-slate-100 shadow-sm hover:border-lime-400 hover:shadow-xl hover:-translate-y-1 cursor-pointer transition-all aspect-[4/5] group relative overflow-hidden">
                <input type="file" className="hidden" accept="video/*" onChange={handleFileUpload} />
                <div className="absolute inset-0 bg-gradient-to-br from-lime-50/50 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                <div className="bg-lime-100 p-5 rounded-2xl mb-6 group-hover:scale-110 group-hover:rotate-3 transition-all duration-300 shadow-sm">
                    <VideoIcon className="w-10 h-10 text-lime-700" />
                </div>
                <span className="font-bold text-slate-800 text-lg">{t.video}</span>
                <span className="text-sm text-slate-400 mt-2 font-medium">{t.videoDesc}</span>
            </label>

            {/* Local Audio */}
            <label className="flex flex-col items-center justify-center bg-white p-8 rounded-[2rem] border border-slate-100 shadow-sm hover:border-purple-400 hover:shadow-xl hover:-translate-y-1 cursor-pointer transition-all aspect-[4/5] group relative overflow-hidden">
                <input type="file" className="hidden" accept="audio/*" onChange={handleFileUpload} />
                <div className="absolute inset-0 bg-gradient-to-br from-purple-50/50 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                <div className="bg-purple-100 p-5 rounded-2xl mb-6 group-hover:scale-110 group-hover:-rotate-3 transition-all duration-300 shadow-sm">
                    <AudioIcon className="w-10 h-10 text-purple-600" />
                </div>
                <span className="font-bold text-slate-800 text-lg">{t.audio}</span>
                <span className="text-sm text-slate-400 mt-2 font-medium">{t.audioDesc}</span>
            </label>

            {/* PDF */}
            <label className="flex flex-col items-center justify-center bg-white p-8 rounded-[2rem] border border-slate-100 shadow-sm hover:border-orange-400 hover:shadow-xl hover:-translate-y-1 cursor-pointer transition-all aspect-[4/5] group relative overflow-hidden">
                <input type="file" className="hidden" accept="application/pdf" onChange={handleFileUpload} />
                <div className="absolute inset-0 bg-gradient-to-br from-orange-50/50 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                <div className="bg-orange-100 p-5 rounded-2xl mb-6 group-hover:scale-110 group-hover:rotate-2 transition-all duration-300 shadow-sm">
                    <DocumentIcon className="w-10 h-10 text-orange-600" />
                </div>
                <span className="font-bold text-slate-800 text-lg">{t.books}</span>
                <span className="text-sm text-slate-400 mt-2 font-medium">{t.booksDesc}</span>
            </label>

             {/* YouTube/Web */}
             <button 
                onClick={() => alert("For this demo, please use local files as YouTube/Web requires a backend proxy to bypass CORS.")}
                className="flex flex-col items-center justify-center bg-slate-50 p-8 rounded-[2rem] border border-slate-100 shadow-inner hover:bg-white hover:border-blue-400 hover:shadow-xl hover:-translate-y-1 cursor-pointer transition-all aspect-[4/5] group relative overflow-hidden"
             >
                <div className="bg-blue-100 p-5 rounded-2xl mb-6 group-hover:scale-110 group-hover:-rotate-2 transition-all duration-300 shadow-sm">
                    <YouTubeIcon className="w-10 h-10 text-blue-600" />
                </div>
                <span className="font-bold text-slate-800 text-lg">{t.web}</span>
                <span className="text-sm text-slate-400 mt-2 font-medium">{t.webDesc}</span>
            </button>
        </div>
        
        <div className="mt-12 text-center text-slate-400 text-sm">
           <p>{t.poweredBy}</p>
        </div>
    </div>
  );

  const renderControlBar = () => {
      // Progress percentage
      const progress = duration > 0 ? (currentTime / duration) * 100 : 0;
      
      return (
          <div className="bg-[#f0f2eb] p-4 rounded-[2rem] mx-4 mb-4 mt-2 shadow-sm border border-white/50">
              {/* Top Row: Slider and Time */}
              <div className="flex items-center gap-3 mb-4 px-2">
                   <span className="text-xs font-mono font-medium text-slate-500 w-10 text-right">{formatTime(currentTime)}</span>
                   <div className="flex-1 relative h-1.5 bg-slate-300 rounded-full group cursor-pointer">
                        <div className="absolute inset-0 rounded-full overflow-hidden">
                             <div className="h-full bg-lime-500 transition-all duration-100" style={{ width: `${progress}%` }}></div>
                        </div>
                        <input 
                            type="range" 
                            min={0} 
                            max={duration || 100} 
                            value={currentTime} 
                            onChange={(e) => {
                                const val = Number(e.target.value);
                                playerRef.current?.setStoreTime(val);
                                setCurrentTime(val);
                            }}
                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        />
                   </div>
                   <span className="text-xs font-mono font-medium text-slate-500 w-10">{formatTime(duration)}</span>
              </div>

              {/* Bottom Row: Buttons */}
              <div className="flex justify-between items-center px-2 sm:px-8">
                  
                  {/* Fixed / Pin */}
                  <button 
                    onClick={() => setIsPinned(!isPinned)}
                    className={`flex flex-col items-center gap-1 transition-colors ${isPinned ? 'text-lime-600' : 'text-slate-400 hover:text-slate-600'}`}
                  >
                      <div className={`p-2 rounded-xl ${isPinned ? 'bg-lime-100' : 'bg-transparent'}`}>
                          <PinIcon className="w-6 h-6" filled={isPinned} />
                      </div>
                      <span className="text-[10px] font-bold">{t.pin}</span>
                  </button>

                  {/* Explain */}
                  <button 
                    onClick={triggerExplanation}
                    className="flex flex-col items-center gap-1 text-slate-700 hover:text-lime-600 transition-colors"
                  >
                      <div className="p-2 bg-white rounded-xl shadow-sm border border-slate-100">
                          <SparklesIcon className="w-6 h-6 text-lime-500" />
                      </div>
                      <span className="text-[10px] font-bold">{t.explain}</span>
                  </button>

                  {/* Loop */}
                  <button 
                    onClick={() => setIsLooping(!isLooping)}
                    className={`flex flex-col items-center gap-1 transition-colors ${isLooping ? 'text-lime-600' : 'text-slate-400 hover:text-slate-600'}`}
                  >
                      <div className={`p-2 rounded-xl ${isLooping ? 'bg-lime-100' : 'bg-transparent'}`}>
                          <LoopIcon className="w-6 h-6" filled={isLooping} />
                      </div>
                      <span className="text-[10px] font-bold">{t.repeat}</span>
                  </button>

                  {/* Speed */}
                  <button 
                    onClick={toggleSpeed}
                    className="flex flex-col items-center gap-1 text-slate-700 hover:text-lime-600 transition-colors"
                  >
                      <div className="p-2 bg-transparent rounded-xl flex items-center gap-0.5">
                           <SpeedIcon className="w-6 h-6" />
                           <span className="text-xs font-bold w-6">{playbackSpeed}x</span>
                      </div>
                      <span className="text-[10px] font-bold">{t.speed}</span>
                  </button>

                  {/* Play/Pause (Big Button) */}
                  <button 
                     onClick={() => playerRef.current?.togglePlay()}
                     className="flex flex-col items-center gap-1"
                  >
                      <div className="p-3 bg-lime-400 rounded-full shadow-lg hover:bg-lime-300 hover:scale-105 transition-all text-black">
                           {isPlaying ? <PauseIcon className="w-8 h-8" /> : <PlayIcon className="w-8 h-8" />}
                      </div>
                      <span className="text-[10px] font-bold mt-1">{isPlaying ? t.pause : t.play}</span>
                  </button>
              </div>
          </div>
      );
  };

  const renderWorkspace = () => (
    <div className="flex flex-col lg:flex-row h-screen overflow-hidden bg-[#f8fafc]">
        
        {/* Left: Media Player / Document Viewer */}
        <div className={`w-full ${media?.type === MediaType.PDF ? 'lg:w-1/2' : 'lg:w-2/3'} relative bg-white flex flex-col shadow-xl z-10 border-r border-slate-100`}>
             {/* Header Overlay */}
             <div className="absolute top-0 left-0 right-0 p-4 z-20 flex justify-between items-center pointer-events-none">
                 <button onClick={() => setMedia(null)} className="text-white bg-black/50 hover:bg-black/70 p-2 rounded-full backdrop-blur-md pointer-events-auto transition-colors">
                    <XIcon className="w-5 h-5" />
                 </button>
                 <div className="flex gap-2 pointer-events-auto">
                    <button onClick={() => setShowSettings(true)} className="text-white bg-black/50 hover:bg-black/70 p-2 rounded-full backdrop-blur-md transition-colors">
                        <GearIcon className="w-5 h-5" />
                    </button>
                    {media && subtitles.length > 0 && (
                        <button onClick={handleExport} className="text-black font-bold text-xs flex items-center gap-2 bg-lime-300 hover:bg-lime-400 px-3 py-1.5 rounded-full shadow-lg transition-transform hover:scale-105">
                            <DownloadIcon className="w-4 h-4" /> 
                            <span>{t.saveSRT}</span>
                        </button>
                    )}
                 </div>
             </div>

             {/* Main Content Area */}
             <div className="flex-1 flex items-center justify-center overflow-hidden relative bg-black">
                {media?.type === MediaType.PDF ? (
                    <div className="w-full h-full bg-[#fdfdfc] overflow-y-auto">
                         <div className="max-w-3xl mx-auto min-h-full p-8 sm:p-12">
                             <div className="flex items-center gap-3 mb-8 border-b border-slate-100 pb-6">
                                <div className="bg-orange-100 p-2 rounded-lg">
                                    <DocumentIcon className="w-6 h-6 text-orange-600" />
                                </div>
                                <div>
                                    <h2 className="font-bold text-slate-800 text-xl">{media.name}</h2>
                                    <p className="text-sm text-slate-400">Bilingual Reader Mode</p>
                                </div>
                             </div>
                             
                             <div className="space-y-8">
                                {subtitles.map((sub) => (
                                    <div key={sub.id} className="group cursor-pointer rounded-xl p-4 -mx-4 hover:bg-slate-50 transition-colors" onClick={() => handleSentenceClick(sub)}>
                                        <p className="text-xl text-slate-800 leading-relaxed mb-3 font-serif">{sub.original}</p>
                                        <p className="text-slate-500 text-base leading-relaxed pl-4 border-l-2 border-lime-300">{sub.translated}</p>
                                    </div>
                                ))}
                             </div>
                         </div>
                    </div>
                ) : (
                    <>
                        <Player 
                            ref={playerRef}
                            media={media!} 
                            currentTime={currentTime}
                            playbackRate={playbackSpeed}
                            onTimeUpdate={handleTimeUpdate}
                            onDurationChange={setDuration}
                            onEnded={() => setIsPlaying(false)}
                        />
                        {/* Overlay Subtitle for Video */}
                        {media?.type === MediaType.VIDEO && subtitles.length > 0 && (
                            <div className="absolute bottom-8 left-4 right-4 flex flex-col items-center text-center pointer-events-none z-10 transition-opacity duration-300">
                                {subtitles.filter(s => currentTime >= s.startTime && currentTime <= s.endTime).map(sub => (
                                    <div key={sub.id} className="bg-black/60 backdrop-blur-sm px-6 py-3 rounded-2xl pointer-events-auto cursor-pointer hover:bg-black/80 transition-all transform hover:scale-105 shadow-2xl max-w-3xl" onClick={() => handleSentenceClick(sub)}>
                                        <p className="text-white text-xl sm:text-2xl font-bold mb-1.5 drop-shadow-md leading-tight">
                                            {sub.original}
                                        </p>
                                        <p className="text-lime-300 text-lg sm:text-lg font-medium drop-shadow-sm">
                                            {sub.translated}
                                        </p>
                                    </div>
                                ))}
                            </div>
                        )}
                    </>
                )}
             </div>

             {/* Control Bar (Only for Audio/Video) */}
             {media?.type !== MediaType.PDF && renderControlBar()}
        </div>

        {/* Right: Transcript / List Side */}
        <div className={`w-full ${media?.type === MediaType.PDF ? 'lg:w-1/2' : 'lg:w-1/3'} bg-white flex flex-col relative z-0`}>
             <div className="px-6 py-5 border-b border-slate-100 flex justify-between items-center bg-white/80 backdrop-blur-sm sticky top-0 z-10">
                <div className="flex items-center gap-3">
                   <div className="w-2 h-8 bg-lime-500 rounded-full"></div>
                   <div>
                       <h3 className="font-bold text-slate-800 text-lg">{t.transcript}</h3>
                       <p className="text-xs text-slate-400 font-medium uppercase tracking-wider">{t.target}: {targetLang.name}</p>
                   </div>
                </div>
                {status.status === 'processing' && (
                    <div className="flex items-center gap-2 bg-lime-50 px-3 py-1.5 rounded-full border border-lime-100">
                        <div className="animate-spin w-4 h-4 border-2 border-lime-500 border-t-transparent rounded-full"></div>
                        <span className="text-xs font-bold text-lime-700">{t.processing}</span>
                    </div>
                )}
             </div>

             <div className="flex-1 overflow-y-auto p-4 space-y-3 no-scrollbar scroll-smooth bg-slate-50/50">
                {subtitles.map((sub) => {
                    // Highlight logic different for PDF vs Video
                    const isActive = media?.type === MediaType.PDF ? false : (currentTime >= sub.startTime && currentTime <= sub.endTime);
                    
                    return (
                        <div 
                            key={sub.id}
                            ref={isActive ? activeSubtitleRef : null}
                            className={`p-5 rounded-2xl transition-all duration-300 cursor-pointer border-2 ${
                                isActive 
                                ? 'bg-white border-lime-400 shadow-lg scale-[1.02] ring-4 ring-lime-50/50' 
                                : 'bg-white border-transparent shadow-sm hover:border-lime-200 hover:shadow-md'
                            }`}
                            onClick={() => {
                                handleSentenceClick(sub);
                                // Optional: if clicking transcript, pause to study? or keep playing?
                                // Default behavior: Seek to time.
                            }}
                        >
                            <div className="flex items-center justify-between mb-3">
                                {media?.type !== MediaType.PDF && (
                                    <span className={`text-[11px] font-bold font-mono px-2 py-1 rounded-md ${isActive ? 'bg-lime-100 text-lime-700' : 'bg-slate-100 text-slate-400'}`}>
                                        {formatTime(sub.startTime)}
                                    </span>
                                )}
                            </div>
                            
                            {/* Interactive Text */}
                            <div className={`text-lg mb-3 leading-relaxed ${isActive ? 'text-slate-900 font-semibold' : 'text-slate-700 font-medium'}`}>
                                {renderSubtitleText(sub)}
                            </div>
                            
                            <div className={`text-base font-serif ${isActive ? 'text-slate-600' : 'text-slate-400'}`}>
                                {sub.translated}
                            </div>
                        </div>
                    );
                })}
                
                {subtitles.length === 0 && status.status === 'processing' && (
                     <div className="flex flex-col items-center justify-center py-20 text-slate-400 space-y-6">
                        <div className="relative">
                            <div className="w-16 h-16 border-4 border-slate-200 rounded-full"></div>
                            <div className="w-16 h-16 border-4 border-lime-500 rounded-full animate-spin absolute top-0 left-0 border-t-transparent"></div>
                        </div>
                        <p className="text-lg font-medium text-slate-500">{t.listening}</p>
                     </div>
                )}
                
                 {subtitles.length === 0 && status.status === 'idle' && media && (
                     <div className="flex flex-col items-center justify-center py-20 text-slate-400 space-y-4">
                        <p>{t.noSubtitles}</p>
                     </div>
                )}
             </div>
        </div>

        {/* Floating Analysis Card */}
        <AnalysisPanel 
            analysis={analysis}
            isLoading={isAnalyzing}
            targetText={analyzingText}
            onClose={() => {
                setAnalysis(null);
                setIsAnalyzing(false);
            }}
            uiLang={uiLang}
        />

        {showSettings && renderSettingsModal()}
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 selection:bg-lime-200 selection:text-lime-900">
      {media ? renderWorkspace() : renderHome()}
    </div>
  );
};

export default App;
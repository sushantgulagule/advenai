import { useState, useRef, useEffect } from 'react';
import './App.css';

function App() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isPdfMode, setIsPdfMode] = useState(false);
  const [uploadedFile, setUploadedFile] = useState(null);
  const messagesEndRef = useRef(null);
  const recognitionRef = useRef(null);
  const fileInputRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    // Setup Speech Recognition
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onresult = (event) => {
        let finalTranscript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          if (event.results[i].isFinal) {
            finalTranscript += event.results[i][0].transcript;
          }
        }
        if (finalTranscript) {
          setInput((prev) => prev + (prev ? ' ' : '') + finalTranscript);
        }
      };

      recognition.onerror = (event) => {
        console.error("Speech recognition error", event.error);
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
    }
  }, []);

  const toggleListening = () => {
    if (isListening) {
      if (recognitionRef.current) recognitionRef.current.stop();
      setIsListening(false);
    } else {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.start();
          setIsListening(true);
        } catch (e) {
          console.error(e);
        }
      } else {
        alert("Speech Recognition is not supported in this browser. Try Chrome or Edge.");
      }
    }
  };

  const speakText = (text) => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel(); // Stop current speaking
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.0;
      utterance.pitch = 1.0;
      window.speechSynthesis.speak(utterance);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file || !file.name.endsWith('.pdf')) {
      alert("Please select a valid PDF file.");
      return;
    }

    setLoading(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await fetch('http://127.0.0.1:8000/upload-pdf', {
        method: 'POST',
        body: formData,
      });

      const data = await response.json();
      if (response.ok) {
        setUploadedFile(file.name);
        setIsPdfMode(true);
        setMessages((prev) => [...prev, { role: 'bot', content: `✅ ${data.message}` }]);
      } else {
        alert(data.detail || "Upload failed");
      }
    } catch (error) {
      console.error(error);
      alert("Error connecting to backend for upload.");
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async () => {
    if (!input.trim()) return;

    if (isListening) {
      toggleListening(); // stop listening before sending
    }

    const userMessage = { role: 'user', content: input };
    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setLoading(true);

    try {
      const endpoint = isPdfMode ? 'http://127.0.0.1:8000/ask-pdf' : 'http://127.0.0.1:8000/chat';
      const body = isPdfMode 
        ? JSON.stringify({ question: input })
        : JSON.stringify({ 
            message: input,
            context: messages.slice(-5).map(m => m.content) 
          });

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body,
      });

      const data = await response.json();
      
      const botMessage = { 
        role: 'bot', 
        content: data.response,
        products: data.products || []
      };
      
      setMessages((prev) => [...prev, botMessage]);
      speakText(data.response); // Speak the AI response out loud
    } catch (error) {
      const errorMsg = 'Connection error to the backend.';
      setMessages((prev) => [...prev, { role: 'bot', content: errorMsg }]);
      speakText(errorMsg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="chat-container">
      <header className="chat-header">
        <div className="header-main">
          <h1>Adharsh Bencher AI Chat</h1>
          <p>Adarsh Ventures</p>
        </div>
        {uploadedFile && (
          <div className={`mode-toggle ${isPdfMode ? 'pdf-active' : ''}`} onClick={() => setIsPdfMode(!isPdfMode)}>
            <span className="mode-label">{isPdfMode ? "PDF Mode" : "Chat Mode"}</span>
            <span className="file-indicator">📄 {uploadedFile}</span>
          </div>
        )}
      </header>
      
      <div className="chat-box">
        {messages.map((msg, idx) => (
          <div key={idx} className={`message-wrapper ${msg.role}`}>
            <div className="message-bubble">
              <p className="message-content">{msg.content}</p>
              {msg.products && msg.products.length > 0 && (
                <div className="product-suggestions">
                  <p className="product-title">Suggested Products:</p>
                  <div className="product-list">
                    {msg.products.map((p, i) => (
                      <div key={i} className="product-card" title={p.title}>
                        <img src={p.image} alt={p.title} />
                        <div className="product-info">
                          <span className="p-name">{p.title.length > 25 ? p.title.substring(0, 25) + '...' : p.title}</span>
                          <span className="p-price">${p.price}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
        {loading && (
          <div className="message-wrapper bot">
            <div className="message-bubble loading">
              <div className="dot-typing"></div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className="chat-input-area">
        <button 
          className={`mic-button ${isListening ? 'listening' : ''}`}
          onClick={toggleListening}
          title={isListening ? "Stop listening" : "Start typing with voice"}
        >
          {isListening ? '🛑' : '🎙️'}
        </button>
        
        <input 
          type="file" 
          ref={fileInputRef} 
          onChange={handleFileUpload} 
          accept=".pdf" 
          style={{ display: 'none' }} 
        />
        
        <button 
          className="attach-button"
          onClick={() => fileInputRef.current.click()}
          title="Attach PDF"
        >
          📎
        </button>
        <input 
          type="text" 
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSend()}
          placeholder="Ask something or speak your question..." 
        />
        <button onClick={handleSend} disabled={loading} className="send-button">
          {loading ? '...' : 'Send'}
        </button>
      </div>
    </div>
  );
}

export default App;

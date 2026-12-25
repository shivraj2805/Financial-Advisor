import React, { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { User, Send, Loader2, Sparkles, RotateCcw, AlertCircle } from 'lucide-react';
import SimpleIcons from '../components/SimpleIcons';

const Chatbot = () => {
  const [messages, setMessages] = useState([
    {
      id: 1,
      role: 'bot',
      content: "Hello! I'm Dhan Sarthi, your personal financial advisor. I can help you with personal finance, investments, government schemes, tax planning, and more. What would you like to know today?",
      timestamp: new Date().toISOString()
    }
  ]);
  const [inputMessage, setInputMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [lastFailedMessage, setLastFailedMessage] = useState('');
  const messagesContainerRef = useRef(null);
  const backend_url = process.env.REACT_APP_BACKEND_URL || "http://localhost:8080";

  const scrollToBottom = () => {
    const container = messagesContainerRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const sendMessage = async (messageText) => {
    if (!messageText.trim()) return;

    const userMessage = {
      id: Date.now(),
      role: 'user',
      content: messageText,
      timestamp: new Date().toISOString()
    };

    setMessages(prev => [...prev, userMessage]);
    setInputMessage('');
    setLastFailedMessage('');
    setIsLoading(true);

    try {
      // Prepare conversation history for context
      const conversationHistory = messages.map(msg => ({
        role: msg.role,
        content: msg.content
      }));

      const token = localStorage.getItem('token');
      const response = await fetch(`${backend_url}/api/financial-advice/chat`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          message: messageText,
          conversationHistory: conversationHistory
        }),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to get response');
      }

      const data = await response.json();
      
      const botMessage = {
        id: Date.now() + 1,
        role: 'bot',
        content: data.response,
        truncated: Boolean(data.truncated),
        disclaimer: data.disclaimer || '',
        timestamp: data.timestamp || new Date().toISOString()
      };

      setMessages(prev => [...prev, botMessage]);
    } catch (error) {
      setLastFailedMessage(messageText);
      const errorMessage = {
        id: Date.now() + 1,
        role: 'bot',
        isError: true,
        content: error.message || "I'm sorry, I'm having trouble connecting right now. Please try again in a moment.",
        timestamp: new Date().toISOString()
      };

      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendMessage(inputMessage);
  };

  const formatTime = (timestamp) => {
    return new Date(timestamp).toLocaleTimeString([], { 
      hour: '2-digit', 
      minute: '2-digit' 
    });
  };

  return (
    <div className="flex-1 min-h-full max-w-4xl mx-auto p-3 sm:p-4">
      <div className="bg-white rounded-xl shadow-xl h-[calc(100vh-8.5rem)] min-h-[520px] max-h-[820px] w-full flex flex-col overflow-hidden border border-green-200 relative group backdrop-blur-sm">
        {/* Enhanced animated background gradient */}
        <div className="absolute inset-0 bg-gradient-to-br from-green-50 via-white to-emerald-50 opacity-60 group-hover:opacity-80 transition-all duration-700"></div>
        
        {/* Animated geometric shapes background */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          {/* Floating circles */}
          <div className="absolute top-4 left-4 w-3 h-3 bg-gradient-to-r from-green-300 to-emerald-400 rounded-full animate-pulse opacity-70 blur-sm"></div>
          <div className="absolute top-12 right-8 w-2 h-2 bg-emerald-400 rounded-full animate-ping opacity-50"></div>
          <div className="absolute bottom-20 left-12 w-2.5 h-2.5 bg-green-200 rounded-full animate-bounce opacity-60"></div>
          <div className="absolute top-1/3 right-4 w-1.5 h-1.5 bg-green-300 rounded-full animate-pulse opacity-40" style={{animationDelay: '1s'}}></div>
          <div className="absolute bottom-1/3 left-6 w-1 h-1 bg-emerald-300 rounded-full animate-ping opacity-30" style={{animationDelay: '2s'}}></div>
          
          {/* Animated lines */}
          <div className="absolute top-1/4 left-0 w-16 h-0.5 bg-gradient-to-r from-transparent via-green-200 to-transparent animate-pulse opacity-30"></div>
          <div className="absolute bottom-1/4 right-0 w-12 h-0.5 bg-gradient-to-l from-transparent via-emerald-200 to-transparent animate-pulse opacity-30" style={{animationDelay: '1.5s'}}></div>
          
          {/* Glowing orbs */}
          <div className="absolute top-1/2 left-1/4 w-4 h-4 bg-green-300 rounded-full animate-pulse opacity-20 blur-md"></div>
          <div className="absolute bottom-1/2 right-1/4 w-3 h-3 bg-emerald-300 rounded-full animate-pulse opacity-25 blur-md" style={{animationDelay: '0.5s'}}></div>
        </div>
        
        {/* Glass morphism overlay */}
        <div className="absolute inset-0 bg-white/30 backdrop-blur-[2px]"></div>

        {/* Enhanced Chat Header */}
        <div className="p-3 border-b bg-gradient-to-r from-green-500 via-emerald-500 to-green-600 text-white relative z-10 hover:from-green-600 hover:via-emerald-600 hover:to-green-700 transition-all duration-500 shadow-lg">
          {/* Header background effects */}
          <div className="absolute inset-0 bg-gradient-to-r from-green-400/20 to-emerald-400/20 animate-pulse"></div>
          <div className="absolute inset-0 bg-gradient-to-br from-transparent via-white/10 to-transparent"></div>
          
          <div className="flex items-center space-x-3 relative z-10">
            <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center backdrop-blur-sm hover:bg-white/30 transition-all duration-300 hover:scale-110 shadow-lg hover:shadow-xl">
              <SimpleIcons.Bot className="w-6 h-6 text-white drop-shadow-sm" />
            </div>
            <div className="flex-1">
              <h1 className="text-lg font-bold flex items-center drop-shadow-sm">
                Dhan Sarthi
                <Sparkles className="w-4 h-4 ml-2 text-yellow-300 animate-pulse drop-shadow-sm" />
              </h1>
              <p className="text-green-100 text-sm font-medium drop-shadow-sm">Your Personal Financial Guide</p>
            </div>
            <div className="flex space-x-1">
              <div className="w-2 h-2 bg-green-300 rounded-full animate-pulse shadow-sm"></div>
              <div className="w-2 h-2 bg-green-300 rounded-full animate-pulse shadow-sm" style={{animationDelay: '0.2s'}}></div>
              <div className="w-2 h-2 bg-green-300 rounded-full animate-pulse shadow-sm" style={{animationDelay: '0.4s'}}></div>
            </div>
          </div>
        </div>

        {/* Chat Messages */}
        <div
          ref={messagesContainerRef}
          className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-hide bg-gradient-to-b from-gray-50 to-white relative z-10"
        >
          <style>
            {`
              .scrollbar-hide::-webkit-scrollbar {
                display: none;
              }
              .scrollbar-hide {
                -ms-overflow-style: none;
                scrollbar-width: none;
              }
              .animate-fade-in {
                animation: fadeIn 0.5s ease-in-out;
              }
              @keyframes fadeIn {
                from { opacity: 0; transform: translateY(10px); }
                to { opacity: 1; transform: translateY(0); }
              }
              .message-hover {
                transition: all 0.3s ease;
              }
              .message-hover:hover {
                transform: translateY(-1px);
                box-shadow: 0 4px 12px rgba(34, 197, 94, 0.15);
              }
              .typing-dots {
                display: inline-block;
              }
              .typing-dots::after {
                content: '';
                animation: typing 1.5s infinite;
              }
              @keyframes typing {
                0%, 20% { content: ''; }
                40% { content: '.'; }
                60% { content: '..'; }
                80%, 100% { content: '...'; }
              }
            `}
          </style>
          
          {messages.map((message) => (
            <div key={message.id} className={`flex items-start space-x-3 animate-fade-in message-hover ${
              message.role === 'user' ? 'justify-end' : ''
            }`}>
              {message.role === 'bot' && (
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-green-400 to-emerald-500 flex items-center justify-center flex-shrink-0 shadow-md hover:shadow-lg transition-all duration-300 hover:scale-110">
                  <SimpleIcons.Bot className="w-5 h-5 text-white" />
                </div>
              )}
              
              <div className={`max-w-[85%] p-4 rounded-lg shadow-md border transition-all duration-300 backdrop-blur-sm ${
                message.role === 'user' 
                  ? 'bg-gradient-to-br from-green-500 via-emerald-500 to-green-600 text-white rounded-tr-none' 
                  : message.isError
                    ? 'bg-red-50 border-red-200 text-red-800 rounded-tl-none'
                    : 'bg-white/95 border-green-100 rounded-tl-none'
              }`}>
                {message.role === 'user' ? (
                  <p className="text-base font-medium text-white whitespace-pre-wrap">{message.content}</p>
                ) : (
                  <div className="prose prose-sm max-w-none text-gray-800 prose-p:my-1.5 prose-ul:my-1.5 prose-ol:my-1.5 prose-headings:my-2 prose-pre:bg-gray-900 prose-pre:text-gray-100 prose-table:text-xs">
                    {message.isError && <AlertCircle className="inline w-4 h-4 mr-1.5 text-red-600 align-text-bottom" />}
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content || ''}</ReactMarkdown>
                    {message.truncated && (
                      <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1 mt-2">
                        This response reached the maximum length limit. Ask me to continue for more details.
                      </p>
                    )}
                    {message.isError && lastFailedMessage && (
                      <button
                        type="button"
                        onClick={() => sendMessage(lastFailedMessage)}
                        className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:text-red-900 underline"
                      >
                        <RotateCcw className="w-3 h-3" /> Retry message
                      </button>
                    )}
                  </div>
                )}
                <p className={`text-xs mt-2 ${
                  message.role === 'user' ? 'text-green-100' : 'text-gray-500'
                }`}>
                  {formatTime(message.timestamp)}
                </p>
              </div>
              
              {message.role === 'user' && (
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-400 to-blue-600 flex items-center justify-center flex-shrink-0 shadow-md hover:shadow-lg transition-all duration-300 hover:scale-110">
                  <User className="w-5 h-5 text-white" />
                </div>
              )}
            </div>
          ))}

          {/* Enhanced Loading indicator */}
          {isLoading && (
            <div className="flex items-start space-x-3 animate-fade-in">
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-green-400 to-emerald-500 flex items-center justify-center flex-shrink-0 shadow-md animate-pulse">
                <SimpleIcons.Bot className="w-5 h-5 text-white" />
              </div>
              <div className="bg-white p-3 rounded-lg rounded-tl-none shadow-sm border border-green-100 hover:shadow-md transition-all duration-300">
                <div className="flex items-center space-x-2">
                  <Loader2 className="w-4 h-4 text-green-600 animate-spin" />
                  <p className="text-base text-gray-600">
                    Dhan Sarthi is typing<span className="typing-dots"></span>
                  </p>
                </div>
              </div>
            </div>
          )}

        </div>

        {/* Quick Suggestions - Above Input */}
        <div className="border-t border-green-200 p-3 bg-gradient-to-r from-green-50/80 to-emerald-50/80 relative z-10 backdrop-blur-sm">
          <div className="flex flex-wrap gap-2">
            {[
              "Government schemes",
              "Investment advice",
              "How to save money?",
              "Tax saving tips"
            ].map((suggestion, index) => (
              <button
                key={suggestion}
                onClick={() => sendMessage(suggestion)}
                disabled={isLoading}
                className="px-3 py-1 text-sm bg-white/90 border border-green-300 rounded-full hover:bg-green-50 hover:border-green-400 hover:shadow-sm transition-all duration-200 disabled:opacity-50"
                style={{ animationDelay: `${index * 0.1}s` }}
              >
                {suggestion}
              </button>
            ))}
          </div>
        </div>

        {/* Input Area - At Very Bottom */}
        <div className="border-t border-green-200 p-3 bg-gradient-to-r from-green-50/80 to-emerald-50/80 relative z-10 backdrop-blur-sm">
          <form onSubmit={handleSubmit} className="flex items-center space-x-3">
            <div className="flex-1 relative group">
              <input
                type="text"
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                placeholder="Ask me about finance, investments, government schemes..."
                disabled={isLoading}
                className="w-full p-2.5 text-base border border-green-300 rounded-md focus:outline-none focus:border-green-400 focus:ring-2 focus:ring-green-400 focus:ring-opacity-50 disabled:opacity-50 transition-all duration-300 group-hover:border-green-400 bg-white/90 backdrop-blur-sm shadow-sm"
              />
            </div>
            
            <button
              type="submit"
              disabled={!inputMessage.trim() || isLoading}
              aria-label="Send message"
              className="p-2.5 bg-gradient-to-r from-green-500 to-emerald-500 text-white rounded-full hover:from-green-600 hover:to-emerald-600 transition-all duration-300 shadow-md hover:shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Send className="w-4 h-4 drop-shadow-sm" />
            </button>
          </form>
          <p className="text-[11px] text-gray-500 mt-2 text-center">
            Educational financial information only — not SEBI-registered investment advice. Verify projections and consult a qualified advisor before investing.
          </p>
        </div>
      </div>
    </div>
  );
};

export default Chatbot;
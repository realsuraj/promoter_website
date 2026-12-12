import React from 'react';import {createRoot} from 'react-dom/client';import App from './app/App.jsx';import './app/style.css';createRoot(document.getElementById('root')).render(<App/>);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((error) => {
      console.warn('Image cache could not be enabled.', error);
    });
  });
}

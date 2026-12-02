import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    console.error('Dahab AI startup error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="login-screen">
          <div className="login-card" role="alert">
            <span className="brand-mark">ذ</span>
            <h1>دهب AI</h1>
            <p>حدث خطأ أثناء تشغيل التطبيق.</p>
            <small>تم إيقاف الشاشة الفارغة. أعد تحميل الصفحة، وإذا استمر الخطأ أرسل لنا صورة هذه الشاشة.</small>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootElement = document.getElementById('root');

if (rootElement) {
  createRoot(rootElement).render(
    <React.StrictMode>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </React.StrictMode>
  );
} else {
  document.body.textContent = 'تعذّر العثور على مساحة تشغيل دهب AI.';
}

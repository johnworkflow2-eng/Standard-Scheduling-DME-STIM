import React from 'react';
import './LoadingSpinner.css';
import enlyteLogo from '../assets/EnlyteLogo.png';

function LoadingSpinner() {
  return (
    <div className="loading-spinner-container">
      <div className="loading-spinner">
        <img src={enlyteLogo} alt="Enlyte Logo" className="rotating-logo" />
      </div>
      <p className="loading-text">Loading...</p>
    </div>
  );
}

export default LoadingSpinner;

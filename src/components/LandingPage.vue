<template>
  <div class="landing-page">
    <!-- Navigation -->
    <nav class="nav-bar">
      <div class="logo">
        <span class="icon">💈</span>
        <span class="text">Barbershop Analytics</span>
      </div>
      <div class="nav-links">
        <router-link to="/" class="nav-link" v-if="isAuthenticated">Launch App</router-link>
        <button v-else @click="login" class="nav-btn primary">Login</button>
      </div>
    </nav>

    <!-- Hero Section -->
    <header class="hero">
      <div class="hero-content">
        <h1 class="hero-title">
          Master Your Market with <span class="gradient-text">Precision Analytics</span>
        </h1>
        <p class="hero-subtitle">
          The ultimate tool for barbershop owners and investors. Visualize population density, analyze competition, and find the perfect location for your next shop.
        </p>
        <div class="hero-actions">
          <button @click="handleGetStarted" class="cta-btn primary">
            Get Started
            <span class="arrow">→</span>
          </button>
          <button class="cta-btn secondary">Learn More</button>
        </div>
      </div>
      <div class="hero-visual">
         <div class="map-preview-container">
            <img :src="previewImage" alt="App Preview" class="preview-image" />
            <div class="floating-stat stat-1">
                <span class="label">Population</span>
                <span class="value">24,500</span>
            </div>
         </div>
      </div>
    </header>

    <!-- Features Section -->
    <section class="features">
      <div class="section-header">
        <h2>Everything You Need to Scale</h2>
        <p>Powerful tools designed for growth.</p>
      </div>
      
      <div class="feature-grid">
        <div class="feature-card">
          <div class="feature-icon">🗺️</div>
          <h3>Dynamic Mapping</h3>
          <p>Interactive maps with real-time clustering and data visualization.</p>
        </div>
        <div class="feature-card">
          <div class="feature-icon">👥</div>
          <h3>Demographics</h3>
          <p>Detailed population density grids to target high-traffic areas.</p>
        </div>
        <div class="feature-card">
          <div class="feature-icon">📊</div>
          <h3>Smart Analysis</h3>
          <p>Filter by price, rating, and services to find gaps in the market.</p>
        </div>
        <div class="feature-card">
          <div class="feature-icon">✏️</div>
          <h3>Custom Planning</h3>
          <p>Draw zones, mark potential locations, and save your strategy.</p>
        </div>
      </div>
    </section>

    <!-- Social Proof / Stats -->
    <section class="stats-section">
      <div class="stat-item">
        <span class="stat-number">500+</span>
        <span class="stat-label">Shops Tracked</span>
      </div>
      <div class="stat-item">
        <span class="stat-number">10k+</span>
        <span class="stat-label">Data Points</span>
      </div>
      <div class="stat-item">
        <span class="stat-number">98%</span>
        <span class="stat-label">Accuracy</span>
      </div>
    </section>

    <!-- CTA Section -->
    <section class="cta-footer">
      <div class="cta-content">
        <h2>Ready to dominate the industry?</h2>
        <p>Join thousands of smart business owners using data to drive decisions.</p>
        <button @click="handleGetStarted" class="cta-btn large">Start Your Free Trial</button>
      </div>
    </section>

    <footer class="footer">
      <p>&copy; 2024 Barbershop Analytics. All rights reserved.</p>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router';
import auth from '@/services/auth';
import previewImage from '@/assets/preview.jpeg';

const router = useRouter();
const { isAuthenticated, login } = auth;

const handleGetStarted = () => {
  if (isAuthenticated.value) {
    router.push('/');
  } else {
    login();
  }
};
</script>

<style scoped>
.landing-page {
  font-family: 'Inter', system-ui, -apple-system, sans-serif;
  background-color: #0f172a;
  color: #f8fafc;
  min-height: 100vh;
  overflow-x: hidden;
}

/* Nav */
.nav-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 24px 48px;
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  z-index: 10;
}

.logo {
  display: flex;
  align-items: center;
  gap: 12px;
  font-weight: 700;
  font-size: 1.25rem;
}

.logo .icon { font-size: 1.5rem; }

.nav-btn.primary {
  background: #3b82f6;
  color: white;
  border: none;
  padding: 10px 24px;
  border-radius: 8px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}

.nav-btn.primary:hover {
  background: #2563eb;
  transform: translateY(-1px);
}

.nav-link {
    color: #cbd5e1;
    text-decoration: none;
    font-weight: 500;
    transition: color 0.2s;
}

.nav-link:hover { color: white; }

/* Hero */
.hero {
  display: grid;
  grid-template-columns: 1fr 1fr;
  align-items: center;
  gap: 64px;
  padding: 160px 48px 120px;
  max-width: 1400px;
  margin: 0 auto;
}

.hero-title {
  font-size: 4rem;
  line-height: 1.1;
  font-weight: 800;
  margin-bottom: 24px;
  letter-spacing: -0.02em;
}

.gradient-text {
  background: linear-gradient(135deg, #60a5fa 0%, #a78bfa 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
}

.hero-subtitle {
  font-size: 1.25rem;
  color: #94a3b8;
  line-height: 1.6;
  margin-bottom: 40px;
  max-width: 540px;
}

.hero-actions {
  display: flex;
  gap: 16px;
}

.cta-btn {
  padding: 16px 32px;
  border-radius: 12px;
  font-weight: 600;
  font-size: 1.1rem;
  cursor: pointer;
  border: none;
  border: none;
  transition: all 0.2s;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  justify-content: center;
}

.cta-btn.primary {
  background: linear-gradient(135deg, #3b82f6, #2563eb);
  color: white;
  box-shadow: 0 4px 12px rgba(37, 99, 235, 0.3);
}

.cta-btn.primary:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 20px rgba(37, 99, 235, 0.4);
}

.cta-btn.secondary {
  background: rgba(30, 41, 59, 0.5);
  color: #e2e8f0;
  border: 1px solid rgba(148, 163, 184, 0.2);
}

.cta-btn.secondary:hover {
  background: rgba(30, 41, 59, 0.8);
  border-color: rgba(148, 163, 184, 0.4);
}

/* Visual Placeholder */
.map-preview-container {
    width: 100%;
    position: relative;
    border-radius: 24px;
    box-shadow: 0 20px 40px -10px rgba(0,0,0,0.5);
    border: 1px solid #334155;
    overflow: hidden;
}

.preview-image {
    width: 100%;
    height: auto;
    display: block;
    object-fit: cover;
}

.floating-stat {
    position: absolute;
    background: rgba(15, 23, 42, 0.9);
    backdrop-filter: blur(8px);
    border: 1px solid #334155;
    padding: 12px 20px;
    border-radius: 12px;
    display: flex;
    flex-direction: column;
    box-shadow: 0 10px 20px rgba(0,0,0,0.2);
}

.stat-1 { top: 20%; right: -20px; animation: float 6s ease-in-out infinite; }
.stat-2 { bottom: 30%; left: -20px; animation: float 7s ease-in-out infinite reverse; }

@keyframes float {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-10px); }
}

.label { font-size: 0.75rem; color: #94a3b8; text-transform: uppercase; letter-spacing: 1px; }
.value { font-size: 1.25rem; font-weight: 700; color: #f8fafc; }

/* Features */
.features {
  padding: 120px 48px;
  background: #0b1120;
}

.section-header {
  text-align: center;
  margin-bottom: 80px;
}

.section-header h2 {
    font-size: 2.5rem;
    font-weight: 700;
    margin-bottom: 16px;
}

.section-header p {
    font-size: 1.2rem;
    color: #94a3b8;
}

.feature-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 32px;
  max-width: 1200px;
  margin: 0 auto;
}

.feature-card {
  background: #1e293b;
  padding: 40px;
  border-radius: 24px;
  border: 1px solid #334155;
  transition: all 0.3s;
}

.feature-card:hover {
    transform: translateY(-5px);
    border-color: #60a5fa;
    box-shadow: 0 10px 30px -10px rgba(96, 165, 250, 0.2);
}

.feature-icon {
    font-size: 3rem;
    margin-bottom: 24px;
}

.feature-card h3 {
    font-size: 1.5rem;
    margin-bottom: 12px;
    font-weight: 700;
}

.feature-card p {
    color: #94a3b8;
    line-height: 1.6;
}

/* Stats */
.stats-section {
    display: flex;
    justify-content: center;
    gap: 80px;
    padding: 80px 48px;
    border-top: 1px solid #1e293b;
    border-bottom: 1px solid #1e293b;
}

.stat-item {
    text-align: center;
}

.stat-number {
    display: block;
    font-size: 3.5rem;
    font-weight: 800;
    background: linear-gradient(135deg, #f8fafc 0%, #94a3b8 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    margin-bottom: 8px;
}

.stat-label {
    color: #64748b;
    font-weight: 500;
    text-transform: uppercase;
    letter-spacing: 1px;
}

/* CTA Footer */
.cta-footer {
    padding: 160px 24px;
    text-align: center;
    background: radial-gradient(circle at center, #1e293b 0%, #0f172a 100%);
}

.cta-content h2 {
    font-size: 3rem;
    font-weight: 800;
    margin-bottom: 24px;
}

.cta-content p {
    font-size: 1.25rem;
    color: #94a3b8;
    margin-bottom: 48px;
}

.cta-btn.large {
    padding: 20px 48px;
    font-size: 1.25rem;
    background: #3b82f6;
    color: white;
    border: none;
    border-radius: 100px;
    font-weight: 700;
    cursor: pointer;
    border-radius: 100px;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.3s;
    box-shadow: 0 10px 30px rgba(59, 130, 246, 0.3);
    margin: 0 auto; /* Explicitly center if it behaves as block in some contexts, though inline-flex helps */
}

.cta-btn.large:hover {
    background: #2563eb;
    transform: scale(1.05);
    box-shadow: 0 15px 40px rgba(59, 130, 246, 0.4);
}

.footer {
    padding: 40px;
    text-align: center;
    color: #475569;
    border-top: 1px solid #1e293b;
}

@media (max-width: 1024px) {
    .hero {
        grid-template-columns: 1fr;
        padding-top: 120px;
        text-align: center;
    }
    
    .hero-title { font-size: 3rem; }
    .hero-subtitle { margin: 0 auto 40px; }
    .hero-actions { 
        justify-content: center; 
        flex-wrap: wrap;
    }
    .map-preview { display: none; } 
}
</style>

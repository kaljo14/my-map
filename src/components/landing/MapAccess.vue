<template>
  <section id="open-map" class="early-access reveal-section">
    <div class="ea-glow" aria-hidden="true"></div>
    <div class="ea-inner">
      <div class="section-label">{{ t.access.label }}</div>
      <h2 class="ea-title">{{ t.access.title }}</h2>
      <p class="ea-sub">{{ t.access.sub }}</p>

      <RouterLink to="/monitor" class="btn-primary ea-btn">{{
        t.footer.openMap
      }}</RouterLink>
    </div>
  </section>
</template>

<script setup lang="ts">
import { RouterLink } from 'vue-router'
import type { LandingTranslations } from '@/composables/useLandingTranslations'

defineProps<{
  t: LandingTranslations
}>()
</script>

<style scoped>
.early-access {
  position: relative;
  z-index: 1;
  padding: 100px 32px;
  background-image:
    linear-gradient(
      to bottom,
      rgba(8, 9, 12, 0.78) 0%,
      rgba(8, 9, 12, 0.6) 50%,
      rgba(8, 9, 12, 0.85) 100%
    ),
    url('/screen2.png');
  background-size: 110% auto;
  background-position: center 30%;
  background-repeat: no-repeat;
  overflow: hidden;
  animation: eaBgRise 22s ease-in-out infinite alternate;
}
@keyframes eaBgRise {
  0% {
    background-position: center 20%;
    background-size: 110% auto;
  }
  40% {
    background-position: center 40%;
    background-size: 114% auto;
  }
  70% {
    background-position: center 55%;
    background-size: 111% auto;
  }
  100% {
    background-position: center 70%;
    background-size: 110% auto;
  }
}
.early-access::before {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(
    ellipse 80% 60% at 50% 100%,
    rgba(217, 119, 87, 0.05) 0%,
    transparent 70%
  );
  pointer-events: none;
}
.ea-glow {
  position: absolute;
  top: -200px;
  left: 50%;
  transform: translateX(-50%);
  width: 600px;
  height: 400px;
  background: radial-gradient(
    ellipse,
    rgba(217, 119, 87, 0.08) 0%,
    transparent 70%
  );
  pointer-events: none;
  filter: blur(40px);
}
.ea-inner {
  max-width: 560px;
  margin: 0 auto;
  text-align: center;
  position: relative;
}

/* Section label */
.section-label {
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--orange);
  margin-bottom: 16px;
}

.ea-title {
  font-family: 'Syne', sans-serif;
  font-size: clamp(1.8rem, 3vw, 2.4rem);
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--text);
  margin-bottom: 16px;
  line-height: 1.1;
}
.ea-sub {
  font-size: 0.95rem;
  line-height: 1.7;
  color: var(--text-2);
  font-weight: 300;
  margin-bottom: 40px;
}
.btn-primary {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: var(--orange);
  color: #08090c;
  font-family: 'DM Sans', sans-serif;
  font-size: 0.9rem;
  font-weight: 600;
  padding: 12px 24px;
  border-radius: 4px;
  text-decoration: none;
  border: none;
  cursor: pointer;
  letter-spacing: 0.01em;
  transition: all 0.2s;
  position: relative;
  overflow: hidden;
}
.btn-primary::before {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(
    135deg,
    rgba(245, 240, 232, 0.15) 0%,
    transparent 60%
  );
  pointer-events: none;
}
.btn-primary:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 32px rgba(217, 119, 87, 0.35);
}
.ea-btn {
  width: 100%;
  justify-content: center;
  font-size: 1rem;
  font-weight: 700;
  padding: 16px 24px;
  letter-spacing: 0.02em;
  box-shadow:
    0 0 0 1px rgba(217, 119, 87, 0.4),
    0 4px 24px rgba(217, 119, 87, 0.35);
  border-radius: 6px;
}
.ea-btn:hover {
  box-shadow:
    0 0 0 1px rgba(217, 119, 87, 0.6),
    0 8px 32px rgba(217, 119, 87, 0.5);
  transform: translateY(-2px);
}
@media (max-width: 900px) {
  .early-access {
    background-size: cover;
    background-position: center 40%;
    animation: none;
  }
}
@media (max-width: 600px) {
  .early-access {
    padding: 60px 20px;
    background-size: cover;
    background-position: center 40%;
    animation: none;
  }
  .ea-inner {
    max-width: 100%;
  }
  .ea-glow {
    display: none;
  }
  .ea-title {
    font-size: clamp(1.6rem, 6vw, 2rem);
  }
  .ea-btn {
    padding: 15px 20px;
    font-size: 0.95rem;
  }
}
</style>

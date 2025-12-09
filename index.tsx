import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createRoot } from 'react-dom/client';
import { Heart, Hand, Smile, Zap, MessageCircle, Settings, Music, Sparkles, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, RefreshCw } from 'lucide-react';

// --- Constants & Config ---
const CANVAS_WIDTH = 800;
const CANVAS_HEIGHT = 600;
const PLAYER_SIZE = 24;
const SPEED = 3.5;

// Morandi-inspired Palette
const COLORS = {
  bg: '#2C3E50', // Dark Slate Blue (Base)
  bgLight: '#34495E',
  p1: '#F6E58D', // Soft Gold (Sun)
  p2: '#7ED6DF', // Soft Cyan (Moon)
  wall: '#95A5A6',
  switchOff: '#E74C3C',
  switchOn: '#2ECC71',
  bridge: '#95A5A6',
  bridgeActive: '#ECF0F1',
  goal: '#E056FD',
  text: '#ECF0F1',
  particle: 'rgba(255, 255, 255, 0.6)',
  uiBg: 'rgba(44, 62, 80, 0.9)',
};

// --- Types ---
type Vector = { x: number; y: number };
type Player = { pos: Vector; color: string; emote: string | null; emoteTimer: number; id: 1 | 2; outfit: number };
type Particle = { x: number; y: number; vx: number; vy: number; life: number; size: number };
type Entity = { type: 'wall' | 'switch' | 'bridge' | 'goal' | 'water'; id: string; rect: { x: number; y: number; w: number; h: number }; state?: boolean; triggerId?: string };

// --- Game Engine Helper Functions ---
const checkRectCollide = (r1: {x:number, y:number, w:number, h:number}, r2: {x:number, y:number, w:number, h:number}) => {
  return r1.x < r2.x + r2.w && r1.x + r1.w > r2.x && r1.y < r2.y + r2.h && r1.y + r1.h > r2.y;
};

const StardustGame = () => {
  // --- React State for UI ---
  const [gameState, setGameState] = useState<'MENU' | 'PLAYING' | 'VICTORY'>('MENU');
  const [useAI, setUseAI] = useState(false);
  const [messages, setMessages] = useState<{text: string, sender: string}[]>([]);
  const [inputMsg, setInputMsg] = useState('');
  
  // Customization State
  const [p1Outfit, setP1Outfit] = useState(0);
  const [p2Outfit, setP2Outfit] = useState(0);
  const OUTFITS = ['Default', 'Crown', 'Cape', 'Cat Ears'];

  // --- Refs for Game Logic (Mutable state outside React render cycle) ---
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const requestRef = useRef<number>(0);
  const keysPressed = useRef<Set<string>>(new Set());
  const touchControls = useRef<{ up: boolean, down: boolean, left: boolean, right: boolean }>({ up: false, down: false, left: false, right: false });
  
  // Game Entities
  const players = useRef<[Player, Player]>([
    { pos: { x: 100, y: 300 }, color: COLORS.p1, emote: null, emoteTimer: 0, id: 1, outfit: 0 },
    { pos: { x: 100, y: 400 }, color: COLORS.p2, emote: null, emoteTimer: 0, id: 2, outfit: 0 },
  ]);
  
  const particles = useRef<Particle[]>([]);
  
  // Level Design: "The Mirror Lake"
  const level = useRef<Entity[]>([
    // Water (Obstacle)
    { type: 'water', id: 'w1', rect: { x: 300, y: 100, w: 100, h: 400 } },
    { type: 'water', id: 'w2', rect: { x: 550, y: 100, w: 100, h: 400 } },
    
    // Walls
    { type: 'wall', id: 'b1', rect: { x: 0, y: 0, w: 800, h: 20 } }, // Top
    { type: 'wall', id: 'b2', rect: { x: 0, y: 580, w: 800, h: 20 } }, // Bottom
    { type: 'wall', id: 'b3', rect: { x: 0, y: 0, w: 20, h: 600 } }, // Left
    { type: 'wall', id: 'b4', rect: { x: 780, y: 0, w: 20, h: 600 } }, // Right
    
    // Switches
    // Switch 1 (Left Side) activates Bridge 1
    { type: 'switch', id: 's1', rect: { x: 200, y: 200, w: 40, h: 40 }, state: false, triggerId: 'br1' },
    // Switch 2 (Middle Island) activates Bridge 2
    { type: 'switch', id: 's2', rect: { x: 450, y: 450, w: 40, h: 40 }, state: false, triggerId: 'br2' },
    
    // Bridges
    { type: 'bridge', id: 'br1', rect: { x: 300, y: 250, w: 100, h: 60 }, state: false },
    { type: 'bridge', id: 'br2', rect: { x: 550, y: 350, w: 100, h: 60 }, state: false },
    
    // Goal
    { type: 'goal', id: 'g1', rect: { x: 700, y: 280, w: 60, h: 60 } },
  ]);

  // --- Input Handling ---
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => keysPressed.current.add(e.code);
    const handleKeyUp = (e: KeyboardEvent) => keysPressed.current.delete(e.code);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  // --- Game Loop ---
  const update = useCallback(() => {
    if (gameState !== 'PLAYING') return;

    // 1. Player Movement
    const p1 = players.current[0];
    const p2 = players.current[1];
    const moveSpeed = SPEED;

    const movePlayer = (p: Player, dx: number, dy: number) => {
      if (dx === 0 && dy === 0) return;
      
      const newX = p.pos.x + dx;
      const newY = p.pos.y + dy;
      
      const pRect = { x: newX, y: newY, w: PLAYER_SIZE, h: PLAYER_SIZE };
      
      // Collision with Level Entities
      let collided = false;
      for (const ent of level.current) {
        if (ent.type === 'wall') {
          if (checkRectCollide(pRect, ent.rect)) collided = true;
        } else if (ent.type === 'water') {
           // Can pass if there is an active bridge on top
           const onBridge = level.current.some(b => 
             b.type === 'bridge' && b.state && checkRectCollide(pRect, b.rect)
           );
           if (checkRectCollide(pRect, ent.rect) && !onBridge) collided = true;
        }
      }
      
      if (!collided) {
        p.pos.x = newX;
        p.pos.y = newY;
        
        // Particle trail
        if (Math.random() > 0.7) {
          particles.current.push({
            x: newX + PLAYER_SIZE/2,
            y: newY + PLAYER_SIZE + 5,
            vx: (Math.random() - 0.5) * 0.5,
            vy: (Math.random() - 0.5) * 0.5,
            life: 1.0,
            size: Math.random() * 3 + 1
          });
        }
      }
    };

    // Player 1 Controls (WASD + Touch)
    let dx1 = 0, dy1 = 0;
    if (keysPressed.current.has('KeyW') || touchControls.current.up) dy1 -= moveSpeed;
    if (keysPressed.current.has('KeyS') || touchControls.current.down) dy1 += moveSpeed;
    if (keysPressed.current.has('KeyA') || touchControls.current.left) dx1 -= moveSpeed;
    if (keysPressed.current.has('KeyD') || touchControls.current.right) dx1 += moveSpeed;
    movePlayer(p1, dx1, dy1);

    // Player 2 Controls (Arrows or AI)
    let dx2 = 0, dy2 = 0;
    if (useAI) {
      // Simple AI: Follow P1 but stay a bit behind
      const dist = Math.hypot(p1.pos.x - p2.pos.x, p1.pos.y - p2.pos.y);
      if (dist > 60) {
        if (p1.pos.x > p2.pos.x + 5) dx2 += moveSpeed * 0.8;
        if (p1.pos.x < p2.pos.x - 5) dx2 -= moveSpeed * 0.8;
        if (p1.pos.y > p2.pos.y + 5) dy2 += moveSpeed * 0.8;
        if (p1.pos.y < p2.pos.y - 5) dy2 -= moveSpeed * 0.8;
      }
    } else {
      if (keysPressed.current.has('ArrowUp')) dy2 -= moveSpeed;
      if (keysPressed.current.has('ArrowDown')) dy2 += moveSpeed;
      if (keysPressed.current.has('ArrowLeft')) dx2 -= moveSpeed;
      if (keysPressed.current.has('ArrowRight')) dx2 += moveSpeed;
    }
    movePlayer(p2, dx2, dy2);

    // 2. Logic: Switches and Triggers
    level.current.forEach(ent => {
      if (ent.type === 'switch') {
        const p1Rect = { x: p1.pos.x, y: p1.pos.y, w: PLAYER_SIZE, h: PLAYER_SIZE };
        const p2Rect = { x: p2.pos.x, y: p2.pos.y, w: PLAYER_SIZE, h: PLAYER_SIZE };
        
        // Check if ANY player is on the switch
        const activated = checkRectCollide(p1Rect, ent.rect) || checkRectCollide(p2Rect, ent.rect);
        
        ent.state = activated;
        
        // Update linked bridge
        if (ent.triggerId) {
          const bridge = level.current.find(b => b.id === ent.triggerId);
          if (bridge) bridge.state = activated;
        }
      }
      
      // Goal Condition
      if (ent.type === 'goal') {
         const p1Rect = { x: p1.pos.x, y: p1.pos.y, w: PLAYER_SIZE, h: PLAYER_SIZE };
         const p2Rect = { x: p2.pos.x, y: p2.pos.y, w: PLAYER_SIZE, h: PLAYER_SIZE };
         if (checkRectCollide(p1Rect, ent.rect) && checkRectCollide(p2Rect, ent.rect)) {
           setGameState('VICTORY');
         }
      }
    });

    // 3. Particles
    particles.current.forEach(p => {
      p.x += p.vx;
      p.y += p.vy;
      p.life -= 0.02;
    });
    particles.current = particles.current.filter(p => p.life > 0);
    
    // 4. Emote Timers
    players.current.forEach(p => {
      if (p.emoteTimer > 0) {
        p.emoteTimer -= 0.016; // approx 60fps
        if (p.emoteTimer <= 0) p.emote = null;
      }
    });

  }, [gameState, useAI]);

  // --- Rendering ---
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Draw Floor Grid (Subtle)
    ctx.strokeStyle = 'rgba(255,255,255,0.03)';
    ctx.lineWidth = 1;
    for(let i=0; i<CANVAS_WIDTH; i+=40) { ctx.beginPath(); ctx.moveTo(i,0); ctx.lineTo(i, CANVAS_HEIGHT); ctx.stroke(); }
    for(let i=0; i<CANVAS_HEIGHT; i+=40) { ctx.beginPath(); ctx.moveTo(0,i); ctx.lineTo(CANVAS_WIDTH, i); ctx.stroke(); }

    // Draw Entities
    level.current.forEach(ent => {
      if (ent.type === 'water') {
        ctx.fillStyle = '#2980B9'; // Deep water
        ctx.fillRect(ent.rect.x, ent.rect.y, ent.rect.w, ent.rect.h);
        // Water ripples
        ctx.strokeStyle = 'rgba(255,255,255,0.1)';
        ctx.beginPath();
        ctx.moveTo(ent.rect.x + 10, ent.rect.y + 10);
        ctx.lineTo(ent.rect.x + ent.rect.w - 10, ent.rect.y + 10);
        ctx.stroke();
      } else if (ent.type === 'wall') {
        ctx.fillStyle = COLORS.wall;
        ctx.fillRect(ent.rect.x, ent.rect.y, ent.rect.w, ent.rect.h);
        // 3D effect
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.fillRect(ent.rect.x, ent.rect.y + ent.rect.h - 5, ent.rect.w, 5);
      } else if (ent.type === 'bridge') {
        ctx.fillStyle = ent.state ? COLORS.bridgeActive : 'rgba(149, 165, 166, 0.2)';
        ctx.fillRect(ent.rect.x, ent.rect.y, ent.rect.w, ent.rect.h);
        if (!ent.state) {
          ctx.strokeStyle = COLORS.bridge;
          ctx.setLineDash([5, 5]);
          ctx.strokeRect(ent.rect.x, ent.rect.y, ent.rect.w, ent.rect.h);
          ctx.setLineDash([]);
        } else {
           // Glow for active bridge
           ctx.shadowColor = 'white';
           ctx.shadowBlur = 10;
           ctx.fillStyle = 'white';
           ctx.fillRect(ent.rect.x + 5, ent.rect.y + 5, ent.rect.w - 10, ent.rect.h - 10);
           ctx.shadowBlur = 0;
        }
      } else if (ent.type === 'switch') {
        ctx.fillStyle = ent.state ? COLORS.switchOn : COLORS.switchOff;
        // Circular switch
        ctx.beginPath();
        ctx.arc(ent.rect.x + ent.rect.w/2, ent.rect.y + ent.rect.h/2, ent.rect.w/2, 0, Math.PI*2);
        ctx.fill();
        // Inner ring
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 3;
        ctx.stroke();
      } else if (ent.type === 'goal') {
         ctx.save();
         ctx.translate(ent.rect.x + ent.rect.w/2, ent.rect.y + ent.rect.h/2);
         ctx.rotate(Date.now() / 1000);
         ctx.fillStyle = COLORS.goal;
         ctx.shadowColor = COLORS.goal;
         ctx.shadowBlur = 20;
         ctx.fillRect(-20, -20, 40, 40);
         ctx.restore();
         
         ctx.fillStyle = 'white';
         ctx.font = '12px sans-serif';
         ctx.textAlign = 'center';
         ctx.fillText("EXIT", ent.rect.x + ent.rect.w/2, ent.rect.y - 10);
      }
    });

    // Draw Players
    players.current.forEach(p => {
      ctx.save();
      ctx.translate(p.pos.x + PLAYER_SIZE/2, p.pos.y + PLAYER_SIZE/2);
      
      // Glow
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 15;
      
      // Base Shape
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, PLAYER_SIZE/2, 0, Math.PI * 2);
      ctx.fill();
      
      // Outfit / Accessory
      ctx.fillStyle = 'white';
      ctx.shadowBlur = 0;
      if (OUTFITS[p.outfit] === 'Crown') {
         ctx.beginPath();
         ctx.moveTo(-8, -10);
         ctx.lineTo(-4, -18);
         ctx.lineTo(0, -10);
         ctx.lineTo(4, -18);
         ctx.lineTo(8, -10);
         ctx.fill();
      } else if (OUTFITS[p.outfit] === 'Cat Ears') {
         ctx.beginPath();
         ctx.moveTo(-10, -5);
         ctx.lineTo(-12, -15);
         ctx.lineTo(-4, -8);
         ctx.fill();
         ctx.beginPath();
         ctx.moveTo(10, -5);
         ctx.lineTo(12, -15);
         ctx.lineTo(4, -8);
         ctx.fill();
      } else if (OUTFITS[p.outfit] === 'Cape') {
         ctx.fillStyle = p.color;
         ctx.globalAlpha = 0.6;
         ctx.beginPath();
         ctx.moveTo(-10, 5);
         ctx.lineTo(0, 20);
         ctx.lineTo(10, 5);
         ctx.fill();
         ctx.globalAlpha = 1;
      }
      
      ctx.restore();

      // Emote Bubble
      if (p.emote) {
        ctx.save();
        ctx.translate(p.pos.x + PLAYER_SIZE/2, p.pos.y - 20);
        ctx.fillStyle = 'white';
        ctx.beginPath();
        ctx.roundRect(-15, -25, 30, 25, 5);
        ctx.fill();
        ctx.fillStyle = 'black';
        ctx.font = '16px serif';
        ctx.textAlign = 'center';
        ctx.fillText(p.emote, 0, -8);
        ctx.restore();
      }
    });

    // Draw Particles
    ctx.fillStyle = COLORS.particle;
    particles.current.forEach(p => {
      ctx.globalAlpha = p.life;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI*2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;

  }, []);

  // --- Animation Loop ---
  useEffect(() => {
    const loop = () => {
      update();
      draw();
      requestRef.current = requestAnimationFrame(loop);
    };
    requestRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(requestRef.current!);
  }, [update, draw]);

  // --- Helpers ---
  const triggerEmote = (playerId: 1 | 2, symbol: string) => {
    const p = players.current.find(p => p.id === playerId);
    if (p) {
      p.emote = symbol;
      p.emoteTimer = 2.0;
      
      // Particle Burst
      for(let i=0; i<10; i++) {
        particles.current.push({
          x: p.pos.x + PLAYER_SIZE/2,
          y: p.pos.y + PLAYER_SIZE/2,
          vx: (Math.random() - 0.5) * 3,
          vy: (Math.random() - 0.5) * 3,
          life: 1.5,
          size: Math.random() * 4
        });
      }
    }
  };

  const sendChat = () => {
    if (!inputMsg.trim()) return;
    setMessages(prev => [...prev.slice(-4), { text: inputMsg, sender: 'You' }]);
    setInputMsg('');
    triggerEmote(1, '💬');
  };

  // --- Touch Handlers ---
  const handleTouchStart = (direction: 'up' | 'down' | 'left' | 'right') => {
    touchControls.current[direction] = true;
  };
  const handleTouchEnd = (direction: 'up' | 'down' | 'left' | 'right') => {
    touchControls.current[direction] = false;
  };

  // --- Render Components ---
  if (gameState === 'MENU') {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-gradient-to-br from-gray-900 via-blue-900 to-gray-800 text-white font-sans p-4">
        <div className="mb-6 md:mb-8 text-center">
          <h1 className="text-4xl md:text-6xl font-light mb-2 tracking-widest text-transparent bg-clip-text bg-gradient-to-r from-yellow-200 to-cyan-200" style={{ fontFamily: 'serif' }}>
            STARDUST TOGETHER
          </h1>
          <p className="text-gray-400 italic text-sm md:text-base">"Journey through the scattered light"</p>
        </div>
        
        <div className="bg-white/10 backdrop-blur-md p-6 md:p-8 rounded-2xl shadow-2xl w-full max-w-2xl border border-white/10">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-8 mb-8">
             {/* P1 Customization */}
             <div className="bg-black/20 p-4 md:p-6 rounded-xl text-center">
                <div className="w-16 h-16 rounded-full mx-auto mb-4 shadow-[0_0_20px_rgba(246,229,141,0.5)]" style={{ backgroundColor: COLORS.p1 }}></div>
                <h3 className="text-yellow-200 text-xl mb-4">Sun Traveler</h3>
                <div className="flex items-center justify-between bg-black/30 rounded-lg p-2">
                  <button onClick={() => setP1Outfit((p1Outfit - 1 + OUTFITS.length) % OUTFITS.length)} className="p-2 hover:bg-white/10 rounded">◀</button>
                  <span>{OUTFITS[p1Outfit]}</span>
                  <button onClick={() => setP1Outfit((p1Outfit + 1) % OUTFITS.length)} className="p-2 hover:bg-white/10 rounded">▶</button>
                </div>
                <p className="mt-4 text-sm text-gray-400">Controls: WASD / Touch</p>
             </div>
             
             {/* P2 Customization */}
             <div className="bg-black/20 p-4 md:p-6 rounded-xl text-center">
                <div className="w-16 h-16 rounded-full mx-auto mb-4 shadow-[0_0_20px_rgba(126,214,223,0.5)]" style={{ backgroundColor: COLORS.p2 }}></div>
                <h3 className="text-cyan-200 text-xl mb-4">Moon Shadow</h3>
                <div className="flex items-center justify-between bg-black/30 rounded-lg p-2">
                  <button onClick={() => setP2Outfit((p2Outfit - 1 + OUTFITS.length) % OUTFITS.length)} className="p-2 hover:bg-white/10 rounded">◀</button>
                  <span>{OUTFITS[p2Outfit]}</span>
                  <button onClick={() => setP2Outfit((p2Outfit + 1) % OUTFITS.length)} className="p-2 hover:bg-white/10 rounded">▶</button>
                </div>
                <div className="mt-4 flex items-center justify-center gap-2">
                  <label className="text-sm text-gray-400 cursor-pointer flex items-center gap-2 select-none">
                    <input type="checkbox" checked={useAI} onChange={e => setUseAI(e.target.checked)} className="accent-cyan-400 w-4 h-4" />
                    AI Partner
                  </label>
                </div>
             </div>
          </div>
          
          <button 
            onClick={() => {
              players.current[0].outfit = p1Outfit;
              players.current[1].outfit = p2Outfit;
              setGameState('PLAYING');
            }}
            className="w-full py-4 bg-gradient-to-r from-yellow-500/80 to-cyan-500/80 hover:from-yellow-400 hover:to-cyan-400 rounded-xl text-xl font-bold tracking-widest transition-all shadow-lg active:scale-95"
          >
            BEGIN JOURNEY
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col items-center justify-center min-h-screen bg-gray-900 text-white overflow-hidden touch-none select-none">
      {/* HUD Header */}
      <div className="absolute top-0 w-full p-4 flex justify-between items-start z-10 pointer-events-none">
        <div className="flex gap-4 pointer-events-auto bg-black/30 backdrop-blur rounded-full px-4 py-1 border border-white/5">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-yellow-200 animate-pulse"></div>
            <span className="text-yellow-100 font-light text-sm">Mirror Lake</span>
          </div>
        </div>
        <div className="flex gap-2 pointer-events-auto">
           <button className="p-2 bg-black/30 backdrop-blur rounded-full hover:bg-white/20 border border-white/5"><Settings size={18} /></button>
        </div>
      </div>

      {/* Game Canvas Container */}
      <div className="relative w-full h-full flex items-center justify-center">
        <canvas 
          ref={canvasRef} 
          width={CANVAS_WIDTH} 
          height={CANVAS_HEIGHT} 
          className="bg-slate-800 max-w-full max-h-screen object-contain shadow-2xl"
          style={{ aspectRatio: `${CANVAS_WIDTH}/${CANVAS_HEIGHT}` }}
        />
        
        {/* Victory Overlay */}
        {gameState === 'VICTORY' && (
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm flex flex-col items-center justify-center z-50 animate-fade-in">
            <Sparkles className="text-yellow-200 mb-4 w-16 h-16 animate-spin-slow" />
            <h2 className="text-5xl font-serif text-white mb-2">Level Cleared</h2>
            <p className="text-cyan-200 mb-8">Harmony Restored</p>
            <button 
              onClick={() => {
                 // Reset
                 players.current[0].pos = { x: 100, y: 300 };
                 players.current[1].pos = { x: 100, y: 400 };
                 setGameState('MENU'); 
              }}
              className="px-8 py-3 bg-white/20 hover:bg-white/30 rounded-full border border-white/40 transition-colors flex items-center gap-2"
            >
              <RefreshCw size={18} /> Return to Camp
            </button>
          </div>
        )}
      </div>

      {/* UI Overlay Layer */}
      <div className="absolute inset-0 pointer-events-none flex flex-col justify-end p-4 md:p-6">
        
        <div className="flex items-end justify-between gap-4 w-full">
          
          {/* Mobile D-Pad (Visible on small screens or always) */}
          <div className="pointer-events-auto md:hidden grid grid-cols-3 gap-1 p-2 bg-black/20 backdrop-blur-md rounded-full border border-white/5">
             <div />
             <button 
               onTouchStart={() => handleTouchStart('up')} 
               onTouchEnd={() => handleTouchEnd('up')}
               className="w-12 h-12 bg-white/10 rounded-full flex items-center justify-center active:bg-white/30"
             ><ArrowUp size={24}/></button>
             <div />
             <button 
               onTouchStart={() => handleTouchStart('left')} 
               onTouchEnd={() => handleTouchEnd('left')}
               className="w-12 h-12 bg-white/10 rounded-full flex items-center justify-center active:bg-white/30"
             ><ArrowLeft size={24}/></button>
             <button 
               onTouchStart={() => handleTouchStart('down')} 
               onTouchEnd={() => handleTouchEnd('down')}
               className="w-12 h-12 bg-white/10 rounded-full flex items-center justify-center active:bg-white/30"
             ><ArrowDown size={24}/></button>
             <button 
               onTouchStart={() => handleTouchStart('right')} 
               onTouchEnd={() => handleTouchEnd('right')}
               className="w-12 h-12 bg-white/10 rounded-full flex items-center justify-center active:bg-white/30"
             ><ArrowRight size={24}/></button>
          </div>

          {/* Chat & Emotes (Right Side) */}
          <div className="flex flex-col items-end gap-2 w-full md:w-1/3 max-w-sm pointer-events-auto ml-auto">
             {/* Emote Bar */}
             <div className="flex gap-2 mb-2">
                {[
                  { icon: <Hand size={20} />, label: '👋' },
                  { icon: <Heart size={20} className="text-pink-400" />, label: '💖' },
                  { icon: <Smile size={20} className="text-yellow-400" />, label: '😅' },
                  { icon: <Zap size={20} className="text-purple-400" />, label: '🎉' },
                ].map((emoji, idx) => (
                  <button 
                    key={idx}
                    onClick={() => triggerEmote(1, emoji.label)}
                    className="p-3 bg-black/40 backdrop-blur-md rounded-full border border-white/10 hover:bg-white/20 transition-transform active:scale-90"
                  >
                    {emoji.icon}
                  </button>
                ))}
             </div>

            {/* Chat Messages */}
            <div className="flex flex-col items-end gap-1 w-full mb-1 h-32 overflow-hidden justify-end mask-image-gradient">
              {messages.map((m, i) => (
                <div key={i} className="bg-black/60 backdrop-blur px-3 py-1 rounded-lg text-sm border-l-2 border-cyan-400 animate-fade-in shadow-sm max-w-full break-words">
                  <span className="opacity-50 text-xs mr-2">{m.sender}:</span>
                  {m.text}
                </div>
              ))}
            </div>
            
            {/* Input */}
            <div className="flex w-full bg-black/60 backdrop-blur-md rounded-xl overflow-hidden border border-white/10 shadow-lg">
              <input 
                type="text" 
                value={inputMsg}
                onChange={(e) => setInputMsg(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && sendChat()}
                placeholder="Chat..."
                className="bg-transparent px-4 py-3 w-full outline-none text-sm placeholder-gray-400 text-white min-w-0"
              />
              <button onClick={sendChat} className="px-4 hover:bg-white/10 text-cyan-200 border-l border-white/5">
                <MessageCircle size={20} />
              </button>
            </div>
          </div>
        </div>
      </div>
      
      {/* Desktop Hint */}
      <div className="hidden md:block absolute bottom-2 text-xs text-gray-500 opacity-50 pointer-events-none">
        P1: WASD | P2: Arrows | Co-op Required
      </div>
    </div>
  );
};

const root = createRoot(document.getElementById('root')!);
root.render(<StardustGame />);
/* Topographic contour field.
   Canvases with data-animate drift and bend toward the pointer; the rest draw once. */
(function () {
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Marching squares. Edges: 0 top, 1 right, 2 bottom, 3 left.
  // Index = tl*8 + tr*4 + br*2 + bl*1 (1 when the corner is above the level).
  var CASES = [
    [], [[3, 2]], [[2, 1]], [[3, 1]], [[0, 1]], [[0, 1], [3, 2]], [[0, 2]], [[0, 3]],
    [[0, 3]], [[0, 2]], [[0, 3], [2, 1]], [[0, 1]], [[3, 1]], [[2, 1]], [[3, 2]], []
  ];

  function field(x, y, t, seed) {
    var wx = x + 0.55 * Math.sin(y * 1.1 + t * 0.30 + seed);
    var wy = y + 0.55 * Math.sin(x * 0.9 - t * 0.25 + seed * 1.7);
    return Math.sin(wx * 1.25 + seed) * 0.55 +
           Math.sin(wy * 1.55 - seed * 0.7 + t * 0.40) * 0.55 +
           Math.sin((wx + wy) * 0.85 + seed * 1.3 - t * 0.30) * 0.45 +
           Math.sin(Math.hypot(wx - 2, wy + 1) * 1.7 + t * 0.45) * 0.35;
  }

  // Point where the level crosses an edge of the cell at (x0, y0).
  function edgePoint(e, x0, y0, cell, level, tl, tr, br, bl) {
    if (e === 0) return [x0 + (level - tl) / (tr - tl) * cell, y0];
    if (e === 1) return [x0 + cell, y0 + (level - tr) / (br - tr) * cell];
    if (e === 2) return [x0 + (level - bl) / (br - bl) * cell, y0 + cell];
    return [x0, y0 + (level - tl) / (bl - tl) * cell];
  }

  function Contour(canvas) {
    var self = this;
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.seed = parseFloat(canvas.getAttribute('data-seed') || '1');
    this.cell = parseFloat(canvas.getAttribute('data-cell') || '14');
    this.dark = canvas.getAttribute('data-theme') === 'dark';
    this.animated = canvas.hasAttribute('data-animate') && !reduce;
    this.px = 0.7; this.py = 0.4; this.tx = 0.7; this.ty = 0.4; this.hover = 0;
    this.t = this.seed * 3; this.visible = true; this.last = 0;
    this.resize();
    if ('ResizeObserver' in window) {
      new ResizeObserver(function () { self.resize(); self.draw(); }).observe(canvas);
    }
    if (this.animated) {
      var host = canvas.parentElement;
      host.addEventListener('pointermove', function (e) {
        var r = canvas.getBoundingClientRect();
        self.tx = (e.clientX - r.left) / r.width;
        self.ty = (e.clientY - r.top) / r.height;
        self.hover = 1;
      });
      host.addEventListener('pointerleave', function () { self.hover = 0; });
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (en) { self.visible = en[0].isIntersecting; }).observe(canvas);
      }
      requestAnimationFrame(function loop(now) {
        requestAnimationFrame(loop);
        if (!self.visible || document.hidden || now - self.last < 33) return;
        self.last = now;
        self.t += 0.033;
        self.draw();
      });
    }
    this.draw();
  }

  Contour.prototype.resize = function () {
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.w = this.c.clientWidth;
    this.h = this.c.clientHeight;
    this.dpr = dpr;
    this.c.width = Math.max(1, Math.round(this.w * dpr));
    this.c.height = Math.max(1, Math.round(this.h * dpr));
    this.cols = Math.ceil(this.w / this.cell) + 1;
    this.rows = Math.ceil(this.h / this.cell) + 1;
    this.vals = new Float32Array(this.cols * this.rows);
  };

  Contour.prototype.draw = function () {
    var ctx = this.ctx, w = this.w, h = this.h, cell = this.cell;
    var cols = this.cols, rows = this.rows, v = this.vals;
    if (!w || !h) return;

    this.px += (this.tx - this.px) * 0.06;
    this.py += (this.ty - this.py) * 0.06;
    var k = 3.2 / Math.max(w, h) * (w > 700 ? 1.9 : 1.3);
    var bumpX = this.px * w, bumpY = this.py * h;
    var bump = this.hover ? 1 : 0.35;
    var sigma2 = Math.pow(Math.min(w, h) * 0.32, 2);

    var i, j, idx = 0;
    for (j = 0; j < rows; j++) {
      for (i = 0; i < cols; i++, idx++) {
        var x = i * cell, y = j * cell;
        var val = field(x * k, y * k, this.t, this.seed);
        if (this.animated) {
          var dx = x - bumpX, dy = y - bumpY;
          val += 1.5 * bump * Math.exp(-(dx * dx + dy * dy) / sigma2);
        }
        v[idx] = val;
      }
    }

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    var minor = this.dark ? 'rgba(156,201,219,0.22)' : 'rgba(20,104,138,0.32)';
    var major = this.dark ? 'rgba(156,201,219,0.50)' : 'rgba(20,104,138,0.62)';

    var n = 0;
    for (var level = -2.1; level < 2.4; level += 0.28, n++) {
      var isMajor = n % 4 === 0;
      ctx.beginPath();
      for (j = 0; j < rows - 1; j++) {
        for (i = 0; i < cols - 1; i++) {
          var tl = v[j * cols + i], tr = v[j * cols + i + 1];
          var br = v[(j + 1) * cols + i + 1], bl = v[(j + 1) * cols + i];
          var cs = (tl > level ? 8 : 0) | (tr > level ? 4 : 0) | (br > level ? 2 : 0) | (bl > level ? 1 : 0);
          if (cs === 0 || cs === 15) continue;
          var segs = CASES[cs], x0 = i * cell, y0 = j * cell;
          for (var s = 0; s < segs.length; s++) {
            var a = edgePoint(segs[s][0], x0, y0, cell, level, tl, tr, br, bl);
            var b = edgePoint(segs[s][1], x0, y0, cell, level, tl, tr, br, bl);
            ctx.moveTo(a[0], a[1]);
            ctx.lineTo(b[0], b[1]);
          }
        }
      }
      ctx.lineWidth = isMajor ? 1.4 : 0.9;
      ctx.strokeStyle = isMajor ? major : minor;
      ctx.stroke();
    }
  };

  function init() {
    var els = document.querySelectorAll('canvas.contour');
    for (var i = 0; i < els.length; i++) new Contour(els[i]);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

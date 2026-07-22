(function(window, document, $) {

  // 根据当前屏幕可用宽高，动态算出格子大小和间距，让棋盘始终适配手机屏幕
  function calcConf(len) {
    var marginRatio = 0.12; // 间距相对格子边长的比例
    var availW = window.innerWidth - 32;   // 左右各留一点边距
    var availH = window.innerHeight - 260; // 给分数栏/工具栏/文字留出空间
    var maxWidth = Math.min(340, availW, Math.max(180, availH));
    var size = Math.floor(maxWidth / (len + marginRatio * (len + 1)));
    size = Math.max(28, size); // 极端窄屏也保留最小可点击尺寸
    var margin = Math.max(4, Math.floor(size * marginRatio));
    return {size: size, margin: margin};
  }

  function Game2048(opt) {
    var prefix = opt.prefix;
    var len = opt.len >= 3 && opt.len <= 6 ? opt.len : 4;
    var score = 0;
    var best = 0;
    var winNum = 2048;
    var isGameOver = true;
    var hasWon = false;      // 本局是否已经弹出过“获胜”提示
    var keepPlaying = false; // 获胜后用户是否选择继续游戏
    var board = null;
    var view = null;
    var history = [];        // 撤销栈
    var maxHistory = 20;
    var $undo = $('#' + prefix + '_undo');
    var $container = $('#' + prefix + '_container');
    var $sizeSelect = $('#' + prefix + '_size');

    // 读取上次选择的棋盘大小
    var savedLen = parseInt(localStorage.getItem(prefix + '_len'), 10);
    if (savedLen >= 3 && savedLen <= 6) {
      len = savedLen;
    }
    $sizeSelect.val(len);

    function bestKey(n) {
      return prefix + '_best_' + n + 'x' + n;
    }
    function cloneArr(arr) {
      var copy = [];
      for (var i = 0; i < arr.length; ++i) {
        copy[i] = arr[i].slice();
      }
      return copy;
    }
    function updateUndoState() {
      if (history.length > 0) {
        $undo.removeClass('game-disabled');
      } else {
        $undo.addClass('game-disabled');
      }
    }
    function doMove(dir) {
      if (isGameOver) {
        return;
      }
      history.push({arr: cloneArr(board.arr), score: score});
      if (history.length > maxHistory) {
        history.shift();
      }
      updateUndoState();
      switch (dir) {
        case 'left':  board.moveLeft();  break;
        case 'right': board.moveRight(); break;
        case 'up':    board.moveUp();    break;
        case 'down':  board.moveDown();  break;
      }
    }
    function undo() {
      if (history.length === 0) {
        return;
      }
      var state = history.pop();
      board.arr = state.arr;
      score = state.score;
      view.updateScore(score);
      var stillWon = false;
      for (var x = 0; x < len; ++x) {
        for (var y = 0; y < len; ++y) {
          if (board.arr[x][y] >= winNum) {
            stillWon = true;
          }
        }
      }
      hasWon = stillWon;
      isGameOver = false;
      view.hideOver();
      view.render(board.arr);
      updateUndoState();
    }
    function start() {
      score = 0;
      hasWon = false;
      keepPlaying = false;
      history = [];
      updateUndoState();
      view.updateScore(0);
      view.cleanNum();
      board.init();
      board.generate();
      board.generate();
      isGameOver = false;
    }
    // 按指定尺寸重建棋盘（初始化 / 中途重新开始 / 切换尺寸 都走这里）
    function setupBoard(newLen) {
      var conf = calcConf(newLen);
      len = newLen;
      localStorage.setItem(prefix + '_len', len);
      $sizeSelect.val(len);
      // 只清掉格子和数字方块，保留结束层 #game_over 这类固定结构
      $container.find('.' + prefix + '-cell, .' + prefix + '-num').remove();
      board = new Board(len);
      view = new View(prefix, len, conf.size, conf.margin);
      view.init();
      best = parseInt(localStorage.getItem(bestKey(len)), 10) || 0;
      view.updateBest(best);
      board.onGenerate = function(e) {
        view.addNum(e.x, e.y, e.num);
      };
      board.onMove = function(e) {
        if (!hasWon && !keepPlaying && e.to.num >= winNum) {
          hasWon = true;
          isGameOver = true;
          setTimeout(function() {
            if (hasWon && isGameOver) {
              view.win();
            }
          }, 300);
        }
        if (e.to.num > e.from.num) {
          score += e.to.num;
          view.updateScore(score);
          if (score > best) {
            best = score;
            view.updateBest(best);
            localStorage.setItem(bestKey(len), best);
          }
        }
        view.move(e.from, e.to);
      };
      board.onMoveComplete = function(e) {
        if (!e.moved) {
          history.pop();
          updateUndoState();
          return;
        }
        if (!board.canMove()) {
          isGameOver = true;
          setTimeout(function() {
            if (isGameOver) {
              view.over(score);
            }
          }, 300);
        }
        setTimeout(function(){ board.generate(); }, 150);
      };
      start();
    }
    function confirmReset(message) {
      // 只有真正玩了几步之后才需要二次确认，避免误触丢进度
      if (score > 0 && !isGameOver) {
        return window.confirm(message);
      }
      return true;
    }
    // 键盘控制
    $(document).keydown(function(e) {
      if ([37, 38, 39, 40].indexOf(e.which) === -1) {
        return;
      }
      e.preventDefault(); // 防止方向键滚动页面
      switch (e.which) {
        case 37: doMove('left');  break;
        case 38: doMove('up');    break;
        case 39: doMove('right'); break;
        case 40: doMove('down');  break;
      }
    });
    // 触屏滑动控制（绑定在固定的容器元素上，尺寸切换时不会重复绑定）
    (function() {
      var startX = 0, startY = 0;
      var threshold = 20; // 判定为滑动所需的最小像素距离
      $container.on('touchstart', function(e) {
        if (isGameOver || !e.originalEvent.touches.length) {
          return;
        }
        var t = e.originalEvent.touches[0];
        startX = t.clientX;
        startY = t.clientY;
      });
      $container.on('touchmove', function(e) {
        e.preventDefault(); // 防止滑动棋盘时页面跟着滚动
      });
      $container.on('touchend', function(e) {
        if (isGameOver || !e.originalEvent.changedTouches.length) {
          return;
        }
        var t = e.originalEvent.changedTouches[0];
        var dx = t.clientX - startX;
        var dy = t.clientY - startY;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) {
          return;
        }
        if (Math.abs(dx) > Math.abs(dy)) {
          doMove(dx > 0 ? 'right' : 'left');
        } else {
          doMove(dy > 0 ? 'down' : 'up');
        }
      });
    })();
    // 结束/获胜浮层里的“重新开始”
    $('#' + prefix + '_restart').click(function() {
      setupBoard(len);
    });
    $('#' + prefix + '_continue').click(function() {
      keepPlaying = true;
      isGameOver = false;
      view.hideOver();
    });
    $undo.click(undo);
    // 顶部工具栏：随时可点的“重新开始”
    $('#' + prefix + '_restart_toolbar').click(function() {
      if (confirmReset('重新开始会丢失当前进度，确定吗？')) {
        setupBoard(len);
      }
    });
    // 顶部工具栏：切换棋盘大小
    $sizeSelect.on('change', function() {
      var n = parseInt($sizeSelect.val(), 10);
      if (!confirmReset('切换棋盘大小会重新开始游戏，确定吗？')) {
        $sizeSelect.val(len); // 用户取消，还原选择框
        return;
      }
      setupBoard(n);
    });
    setupBoard(len);
    // 窗口大小变化（比如横竖屏切换）时，只调整布局，不影响当前进度
    var resizeTimer = null;
    $(window).on('resize orientationchange', function() {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function() {
        if (!view) {
          return;
        }
        var conf = calcConf(len);
        if (conf.size !== view.size || conf.margin !== view.margin) {
          view.resize(conf.size, conf.margin);
        }
      }, 150);
    });
  }

  // 数据处理
  function Board(len) {
    this.len = len;
    this.arr = [];
  }

  Board.prototype = {
    // 事件
    onGenerate: function() {},
    onMove: function() {},
    onMoveComplete: function() {},
    // 创建数组
    init: function() {
      for (var arr = [], x = 0, len = this.len; x < len; ++x) {
        arr[x] = [];
        for (var y = 0; y < len; ++y) {
            arr[x][y] = 0;
          }
      }
      this.arr = arr;
    },
    // 在随机位置增加一个随机数
    generate: function() {
      var empty = [];
      for (var x = 0, arr = this.arr, len = arr.length; x < len; ++x) {
        for (var y = 0; y < len; ++y) {
          if (arr[x][y] === 0) {
            empty.push({x: x, y: y});
          }
        }
      }
      if (empty.length < 1) {
        return false;
      }
      var pos = empty[Math.floor((Math.random() * empty.length))];
      this.arr[pos.x][pos.y] = Math.random() < 0.5 ? 2 : 4;
      this.onGenerate({x: pos.x, y: pos.y, num: this.arr[pos.x][pos.y]});
    },
    // 左移
    moveLeft: function() {
      var canMove = false;
      // 从上到下，从左到右
      for (var x = 0, len = this.arr.length; x < len; ++x) {
        for (var y = 0, arr = this.arr[x]; y < len; ++y) {
          // 从 y + 1 位置开始，向右查找
          for (var next = y + 1; next < len; ++next) {
            // 如果 next 单元格是 0，找下一个不是 0 的单元格
            if (arr[next] === 0) {
              continue;
            }
            // 如果 y 数字是 0，则将 next 移动到 y 位置，然后将 y 减 1 重新查找
            if (arr[y] === 0) {
              arr[y] = arr[next];
              this.onMove({from: {x: x, y: next, num: arr[next]}, to: {x: x, y: y, num: arr[y]}});
              arr[next] = 0;
              canMove = true;
              --y;
            // 如果 y 与 next 单元格数字相等，则将 next 移动并合并给 y
            } else if (arr[y] === arr[next]) {
              arr[y] += arr[next];
              this.onMove({from: {x: x, y: next, num: arr[next]}, to: {x: x, y: y, num: arr[y]}});
              arr[next] = 0;
              canMove = true;
            }
            break;
          }
        }
      }
      this.onMoveComplete({moved: canMove});
    },
    moveRight: function() {
      var moved = false;
       for (var x = 0, len = this.arr.length; x < len; ++x) {
        for (var y = len - 1, arr = this.arr[x]; y >= 0; --y) {
          for (var prev = y - 1; prev >= 0; --prev) {
            if (arr[prev] === 0) {
              continue;
            }
            if (arr[y] === 0) {
              arr[y] = arr[prev];
              this.onMove({from: {x: x, y: prev, num: arr[prev]}, to: {x: x, y: y, num: arr[y]}});
              arr[prev] = 0;
              moved = true;
              ++y;
            } else if (arr[y] === arr[prev]) {
              arr[y] += arr[prev];
              this.onMove({from: {x: x, y: prev, num: arr[prev]}, to: {x: x, y: y, num: arr[y]}});
              arr[prev] = 0;
              moved = true;
            }
            break;
          }
        }
      }
      this.onMoveComplete({moved: moved});
    },
    moveUp: function() {
      var canMove = false;
      for (var arr = this.arr, len = arr.length, y = 0; y < len; ++y) {
        for (var x = 0; x < len; ++x) {
          for (var next = x + 1; next < len; ++next) {
            if (arr[next][y] === 0) {
              continue;
            }
            if (arr[x][y] === 0) {
              arr[x][y] = arr[next][y];
              this.onMove({from: {x: next, y: y, num: arr[next][y]}, to: {x: x, y: y, num: arr[x][y]}});
              arr[next][y] = 0;
              canMove = true;
              --x;
            } else if (arr[x][y] === arr[next][y]) {
              arr[x][y] += arr[next][y];
              this.onMove({from: {x: next, y: y, num: arr[next][y]}, to: {x: x, y: y, num: arr[x][y]}});
              arr[next][y] = 0;
              canMove = true;
            }
            break;
          }
        }
      }
      this.onMoveComplete({moved: canMove});
    },
    moveDown: function() {
      var canMove = false;
      for (var arr = this.arr, len = arr.length, y = 0; y < len; ++y) {
        for (var x = len - 1; x >= 0; --x) {
          for (var prev = x - 1; prev >= 0; --prev) {
            if (arr[prev][y] === 0) {
              continue;
            }
            if (arr[x][y] === 0) {
              arr[x][y] = arr[prev][y];
              this.onMove({from: {x: prev, y: y, num: arr[prev][y]}, to: {x: x, y: y, num: arr[x][y]}});
              arr[prev][y] = 0;
              canMove = true;
              ++x;
            } else if (arr[x][y] === arr[prev][y]) {
              arr[x][y] += arr[prev][y];
              this.onMove({from: {x: prev, y: y, num: arr[prev][y]}, to: {x: x, y: y, num: arr[x][y]}});
              arr[prev][y] = 0;
              canMove = true;
            }
            break;
          }
        }
      }
      this.onMoveComplete({moved: canMove});
    },
    canMove: function() {
      for (var x = 0, arr = this.arr, len = arr.length; x < len; ++x) {
        for (var y = 0; y < len; ++y) {
          if (arr[x][y] === 0) {
            return true;
          }
          var curr = arr[x][y], right = arr[x][y + 1];
          var down = arr[x + 1] ? arr[x + 1][y] : null;
          if (right === curr || down === curr) {
            return true;
          }
        }
      }
      return false;
    }
  };

  // 视图处理
  function View(prefix, len, size, margin) {
    this.prefix = prefix;
    this.len = len;           // 单元格单边的数量（实际数量 len * len）
    this.size = size;	        // 每个单元格的边长
    this.margin = margin;	    // 每个单元格的间距
    this.score = $('#' + prefix + '_score');
    this.best = $('#' + prefix + '_best');
    this.container = $('#' + prefix + '_container');
    var containerSize = len * size + margin * (len + 1);
    this.container.css({width:containerSize , height: containerSize});
    this.nums = {};
  }

  View.prototype = {
    // 计算位置
    getPos: function(n) {
      return this.margin + n * (this.size + this.margin);
    },
    // 根据格子大小和数字位数算出合适的字号，避免小棋盘上数字溢出
    getFontSize: function(num) {
      var digits = String(num).length;
      var ratio = digits <= 2 ? 0.42 : (digits === 3 ? 0.34 : 0.28);
      return Math.max(12, Math.round(this.size * ratio));
    },
    init: function() {
      for (var x = 0, len = this.len; x < len; ++x) {
        for (var y = 0; y < len; ++y) {
          var $cell = $('<div class="' + this.prefix + '-cell"></div>');
          $cell.css({
              width: this.size + 'px', height: this.size + 'px', 
              top: this.getPos(x), left: this.getPos(y)
          }).appendTo(this.container);
        }
      }
    },
    addNum: function(x, y, num) {
      var $num = $('<div class="' + this.prefix + '-num ' + this.prefix + '-num-' + num +
        ' ' + this.prefix + '-num-new">');
      $num.text(num).css({
        width: this.size + 'px',
        height: this.size + 'px',
        lineHeight: this.size + 'px',
        fontSize: this.getFontSize(num) + 'px',
        top: this.getPos(x) + 'px',
        left: this.getPos(y) + 'px'
      }).appendTo(this.container);
      this.nums[x + '-' + y] = $num;
    },
    move: function(from, to) {
      var fromIndex = from.x + '-' + from.y, toIndex = to.x + '-' + to.y;
      var clean = this.nums[toIndex];
      var $moving = this.nums[fromIndex];
      this.nums[toIndex] = $moving;
      delete this.nums[fromIndex];
      var classPrefix = this.prefix + '-num-';
      var mergeClass = this.prefix + '-num-merge';
      // 直接设置目标位置，交给 CSS transition 完成平滑移动
      $moving.css({top: this.getPos(to.x) + 'px', left: this.getPos(to.y) + 'px'});
      if (to.num > from.num) {
        // 等移动动画结束后再合并数字，并触发一次“弹出”效果
        var fontSize = this.getFontSize(to.num);
        setTimeout(function() {
          if (clean) {
            clean.remove();
          }
          $moving.text(to.num).css('fontSize', fontSize + 'px')
            .removeClass(classPrefix + from.num).addClass(classPrefix + to.num);
          $moving.removeClass(mergeClass);
          void $moving[0].offsetWidth; // 强制回流，确保动画能重新触发
          $moving.addClass(mergeClass);
        }, 120);
      }
    },
    // 根据数据完整重绘棋盘（无动画），用于撤销等场景
    render: function(arr) {
      this.cleanNum();
      for (var x = 0; x < this.len; ++x) {
        for (var y = 0; y < this.len; ++y) {
          var num = arr[x][y];
          if (num !== 0) {
            var $num = $('<div class="' + this.prefix + '-num ' + this.prefix + '-num-' + num + '">');
            $num.text(num).css({
              width: this.size + 'px',
              height: this.size + 'px',
              lineHeight: this.size + 'px',
              fontSize: this.getFontSize(num) + 'px',
              top: this.getPos(x) + 'px',
              left: this.getPos(y) + 'px'
            }).appendTo(this.container);
            this.nums[x + '-' + y] = $num;
          }
        }
      }
    },
    // 屏幕尺寸变化时调用：只重新计算位置/大小，不影响已有的方块和游戏状态
    resize: function(size, margin) {
      this.size = size;
      this.margin = margin;
      var self = this;
      var containerSize = this.len * size + margin * (this.len + 1);
      this.container.css({width: containerSize, height: containerSize});
      this.container.find('.' + this.prefix + '-cell').each(function(i) {
        var x = Math.floor(i / self.len), y = i % self.len;
        $(this).css({
          width: size + 'px',
          height: size + 'px',
          top: self.getPos(x) + 'px',
          left: self.getPos(y) + 'px'
        });
      });
      for (var key in this.nums) {
        if (!this.nums.hasOwnProperty(key)) {
          continue;
        }
        var pos = key.split('-');
        var x = parseInt(pos[0], 10), y = parseInt(pos[1], 10);
        var $num = this.nums[key];
        var num = parseInt($num.text(), 10);
        $num.css({
          width: size + 'px',
          height: size + 'px',
          lineHeight: size + 'px',
          fontSize: this.getFontSize(num) + 'px',
          top: this.getPos(x) + 'px',
          left: this.getPos(y) + 'px'
        });
      }
    },
    updateScore: function(score) {
      this.score.text(score);
    },
    updateBest: function(best) {
      this.best.text(best);
    },
    win: function() {
      $('#' + this.prefix + '_over_info').html('<p>您获胜了！</p>');
      $('#' + this.prefix + '_continue').removeClass(this.prefix + '-hide');
      $('#' + this.prefix + '_over').removeClass(this.prefix + '-hide');
    },
    over: function(score) {
      $('#' + this.prefix + '_over_info').html('<p>本次得分</p><p>' + score + '</p>');
      $('#' + this.prefix + '_continue').addClass(this.prefix + '-hide');
      $('#' + this.prefix + '_over').removeClass(this.prefix + '-hide');
    },
    hideOver: function() {
      $('#' + this.prefix + '_over').addClass(this.prefix + '-hide');
    },
    cleanNum: function() {
      this.nums = {};
      $('#' + this.prefix + '_continue').addClass(this.prefix + '-hide');
      $('#' + this.prefix + '_over').addClass(this.prefix + '-hide');
      $('.' + this.prefix + '-num').remove();
    }
  };

  window['Game2048'] = Game2048;

})(this, document, jQuery);
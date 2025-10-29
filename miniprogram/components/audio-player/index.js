// components/audio-player/index.js
Component({
  properties: {
    src: {
      type: String,
      value: ''
    },
    title: {
      type: String,
      value: ''
    },
    subtitle: {
      type: String,
      value: ''
    },
    showInfo: {
      type: Boolean,
      value: false
    },
    autoplay: {
      type: Boolean,
      value: false
    }
  },
  data: {
    isPlaying: false,
    isMuted: false,
    progress: 0,
    currentTime: '00:00',
    totalTime: '00:00',
    audioContext: null,
    isReady: false,
    isLoading: false,
    loadingTimeout: null,
    currentSrc: '',
    // componentAutoplay: false, // Tracks autoplay intent from properties or updateSrc options
  },
  lifetimes: {
    attached() {
      // Initialize currentSrc from property if provided
      if (this.properties.src) {
        this.setData({ currentSrc: this.properties.src });
      }
      // Defer InnerAudioContext creation until first play or explicit updateSrc
    },
    detached() {
      // 组件实例被从页面节点树移除时执行
      this.clearLoadingTimeout();
      this.destroyAudioContext();
    }
  },
  methods: {
    // 清除加载超时定时器
    clearLoadingTimeout() {
      if (this.data.loadingTimeout) {
        clearTimeout(this.data.loadingTimeout);
        this.setData({ loadingTimeout: null });
      }
    },
    // 销毁音频上下文
    destroyAudioContext() {
      const { audioContext } = this.data;
      if (audioContext) {
        try {
          audioContext.stop();
          audioContext.destroy();
          this.setData({ audioContext: null }); // 显式置空
          console.log('[AudioPlayer] AudioContext destroyed.');
        } catch (error) {
          console.error('[AudioPlayer] Error destroying audio context:', error);
        }
      }
    },
    // 初始化音频上下文
    initAudioContext() {
      this.destroyAudioContext(); // 确保销毁之前的实例

      const audioContext = wx.createInnerAudioContext();
      audioContext.autoplay = false; // Hardcode to false; component logic will manage play
      console.log(`[AudioPlayer] Initializing new AudioContext. Native autoplay explicitly set to: false.`);

      audioContext.onCanplay(() => {
        console.log(`[AudioPlayer] onCanplay for src: ${audioContext.src}. Expected src: ${this.data.currentSrc}`);
        // Ensure event is for the current src
        if (audioContext.src === this.data.currentSrc || this.data.currentSrc.endsWith(audioContext.src) || audioContext.src.endsWith(this.data.currentSrc)) {
          this.clearLoadingTimeout();
          const duration = audioContext.duration || 0;
          const minutes = Math.floor(duration / 60);
          const seconds = Math.floor(duration % 60);

          this.setData({
            isReady: true,
            isLoading: false,
            totalTime: `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`
          });
          
          // If component's autoplay (from props or updateSrc option) is true, and it's ready
          if (this.data.autoplay && this.data.isReady) {
            console.log(`[AudioPlayer] onCanplay: Component's data.autoplay is true and audio is ready. Attempting to play src: ${audioContext.src}`);
            // Use wx.nextTick to ensure setData has completed and state is stable
            wx.nextTick(() => {
              if (this.data.isReady &&
                  !this.data.isPlaying &&
                  this.data.audioContext && 
                  this.data.audioContext === audioContext && 
                  this.data.audioContext.src === this.data.currentSrc) { 
                  this.play(); // Call the component's play method
              } else {
                  console.log('[AudioPlayer] wx.nextTick in onCanplay: Conditions for play not met or state changed.');
              }
            });
          }
        } else {
            console.warn(`[AudioPlayer] onCanplay event for mismatched src. Current loading: ${this.data.currentSrc}, Event Src: ${audioContext.src}. Ignoring.`);
        }
      });

      // 音频播放错误事件
      audioContext.onError((res) => {
        console.error(`[AudioPlayer] audioContext.onError:`, res, `For src: ${this.data.currentSrc}`);
        this.handleError(res);
      });

      // 音频播放进度更新事件
      audioContext.onTimeUpdate(() => {
        if (!this.data.audioContext) return;
        const currentTime = this.data.audioContext.currentTime || 0;
        const duration = this.data.audioContext.duration || 1;
        const progress = (currentTime / duration) * 100;
        const minutes = Math.floor(currentTime / 60);
        const seconds = Math.floor(currentTime % 60);
        this.setData({
          progress,
          currentTime: `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`
        });
      });

      // 音频自然播放结束事件
      audioContext.onEnded(() => {
        const endedTime = this.data.audioContext ? this.data.audioContext.currentTime : -1;
        const duration = this.data.audioContext ? this.data.audioContext.duration : -1;
        const bufferedTime = this.data.audioContext ? this.data.audioContext.buffered : -1;
        console.log(`[AudioPlayer] onEnded for src: ${this.data.currentSrc}. Ended at: ${endedTime}, Total duration by player: ${duration}, Buffered: ${bufferedTime}s`);
        this.setData({
          isPlaying: false,
          progress: 0,
          currentTime: '00:00'
        });
        this.triggerEvent('ended');
      });

      // 音频开始播放事件
      audioContext.onPlay(() => {
        console.log(`[AudioPlayer] onPlay event for src: ${this.data.audioContext ? this.data.audioContext.src : 'N/A'}`);
        this.setData({ isPlaying: true });
        this.triggerEvent('play');
      });

      // 音频暂停事件
      audioContext.onPause(() => {
        console.log(`[AudioPlayer] onPause event for src: ${this.data.audioContext ? this.data.audioContext.src : 'N/A'}`);
        this.setData({ isPlaying: false });
        this.triggerEvent('pause');
      });
      
      audioContext.onWaiting(() => {
        console.log(`[AudioPlayer] onWaiting triggered for src: ${this.data.currentSrc}. Current time: ${this.data.audioContext ? this.data.audioContext.currentTime : 'N/A'}`);
      });

      audioContext.onSeeking(() => {
        console.log(`[AudioPlayer] onSeeking for src: ${this.data.currentSrc}. Current time: ${this.data.audioContext ? this.data.audioContext.currentTime : 'N/A'}`);
      });

      audioContext.onSeeked(() => {
        console.log(`[AudioPlayer] onSeeked for src: ${this.data.currentSrc}. Current time: ${this.data.audioContext ? this.data.audioContext.currentTime : 'N/A'}`);
      });

      audioContext.onStop(() => {
        console.log(`[AudioPlayer] onStop triggered for src: ${this.data.currentSrc}. Current time: ${this.data.audioContext ? this.data.audioContext.currentTime : 'N/A'}`);
        this.setData({
          isPlaying: false,
          progress: 0,
          currentTime: '00:00'
        });
      });

      this.setData({ audioContext });
      return audioContext;
    },

    // 更新音频源
    updateSrc(src, options = {}) { // options: { playWhenReady: boolean }
      if (!src) {
        console.warn('[AudioPlayer] updateSrc called with no src.');
        if (this.data.audioContext) { // If there's an old context, stop it
            this.data.audioContext.stop();
        }
        this.setData({
            currentSrc: '',
            isReady: false,
            isLoading: false,
            isPlaying: false,
            progress: 0,
            currentTime: '00:00',
            totalTime: '00:00',
            autoplay: false // Reset autoplay if src is cleared
        });
        return;
      }
      console.log(`[AudioPlayer] updateSrc called with new src: ${src}. Options:`, options);

      // If the src is the same and it's already loaded or loading, decide behavior
      if (this.data.currentSrc === src && (this.data.isReady || this.data.isLoading)) {
        console.log(`[AudioPlayer] updateSrc called with the same src: ${src}.`);
        if (options.playWhenReady && this.data.isReady && !this.data.isPlaying) {
          console.log(`[AudioPlayer] Same src, already ready, playWhenReady is true. Playing.`);
          this.play();
        } else if (options.playWhenReady && !this.data.isReady && this.data.isLoading) {
          console.log(`[AudioPlayer] Same src, still loading, playWhenReady is true. Will play onCanplay.`);
          this.setData({ autoplay: true }); // Ensure onCanplay will trigger play
        } else if (!options.playWhenReady) {
            // If not asked to play, and src is same, do nothing or maybe just ensure autoplay is false
            this.setData({ autoplay: false });
        }
        return;
      }
      
      this.setData({
        isReady: false,
        isLoading: true,
        currentSrc: src,
        progress: 0,
        currentTime: '00:00',
        // totalTime: '00:00', // Keep totalTime until new audio loads
        isPlaying: false, // Stop playing if new src is different
        autoplay: !!options.playWhenReady // Set autoplay based on option
      });

      const audioContext = this.initAudioContext(); // This will destroy old context

      this.clearLoadingTimeout();
      const loadingTimeout = setTimeout(() => {
        if (this.data.isLoading && this.data.currentSrc === src) {
          const errorMsg = `音频加载超时: ${src.substring(src.lastIndexOf('/') + 1)}`;
          console.error(`[AudioPlayer] Timeout triggered for src: ${src}. Error: ${errorMsg}`);
          this.handleError({ message: errorMsg, errCode: -1 });
        }
      }, 15000);
      this.setData({ loadingTimeout });

      console.log(`[AudioPlayer] Setting new audioContext.src = ${src}`);
      audioContext.src = src; // Load the new source
    },

    // 播放音频
    play() {
      const { audioContext, isReady, isLoading, currentSrc } = this.data;

      if (!currentSrc) {
        console.warn('[AudioPlayer] Play called but no currentSrc. Requesting default from parent.');
        this.triggerEvent('requestdefaultsrc');
        return;
      }

      // If audioContext is missing or src doesn't match currentSrc, need to load/reload.
      if (!audioContext || audioContext.src !== currentSrc) {
        console.warn(`[AudioPlayer] Play called. Audio context mismatch or missing for ${currentSrc}. Updating src and will play when ready.`);
        // Pass playWhenReady: true to updateSrc.
        // updateSrc will set this.data.autoplay = true, and onCanplay will call this.play() again.
        this.updateSrc(currentSrc, { playWhenReady: true });
        return;
      }

      if (isLoading) {
        console.log(`[AudioPlayer] Play called for ${currentSrc} but it's still loading.`);
        // Optionally, set autoplay to true so it plays when ready if user initiated this play
        this.setData({ autoplay: true });
        return;
      }

      if (!isReady) {
        console.warn(`[AudioPlayer] Play called for ${currentSrc} but not ready.`);
        wx.showToast({ title: '音频准备中，请稍候...', icon: 'none' });
        // Optionally, set autoplay to true to ensure it plays when it becomes ready
        this.setData({ autoplay: true });
        return;
      }

      try {
        console.log(`[AudioPlayer] Attempting to play ${audioContext.src}`);
        audioContext.play();
        // isPlaying will be set by onPlay event handler
      } catch (error) {
        console.error(`[AudioPlayer] Error during audioContext.play() for ${audioContext.src}:`, error);
        this.handleError(error);
      }
    },

    // 处理错误
    handleError(error) {
      console.error('[AudioPlayer] Handling error:', error);
      this.clearLoadingTimeout();

      const errMsg = error.errMsg || (error.message ? error.message : '音频播放失败');
      const displayMsg = (typeof error.errCode !== 'undefined' && error.errMsg) 
                         ? `${error.errMsg} (code: ${error.errCode})` 
                         : errMsg;

      this.setData({
        isPlaying: false,
        isReady: false,
        isLoading: false,
        progress: 0,
        currentTime: '00:00',
      });

      wx.showToast({
        title: displayMsg.length > 30 ? '音频加载失败，请稍后重试' : displayMsg,
        icon: 'none',
        duration: 2500
      });

      this.triggerEvent('error', { error });
    },

    // 切换播放/暂停状态
    togglePlay() {
      const { audioContext, currentSrc, isPlaying, isLoading, isReady } = this.data;

      if (!currentSrc) {
        console.log('[AudioPlayer] togglePlay: currentSrc is empty. Triggering requestdefaultsrc.');
        this.triggerEvent('requestdefaultsrc');
        return;
      }

      // If context exists, src matches, and it's not loading
      if (audioContext && audioContext.src === currentSrc && !isLoading) {
        if (!isReady) {
          console.warn(`[AudioPlayer] togglePlay: Not ready for ${currentSrc}. Attempting to load and play.`);
          // If not ready, treat as a "play" request which might re-initiate load with autoplay.
          this.updateSrc(currentSrc, { playWhenReady: true });
        } else if (isPlaying) {
          this.pause(); // Use component's pause method
        } else {
          this.play(); // Use component's play method
        }
      } else {
        // Context missing, src mismatch, or is loading. Treat as a "play" request for currentSrc.
        // updateSrc with playWhenReady will handle loading and then playing.
        console.log(`[AudioPlayer] togglePlay: Audio context issue or loading for ${currentSrc}. Updating src and will play.`);
        this.updateSrc(currentSrc, { playWhenReady: true });
      }
    },

    // 切换静音状态
    toggleMute() {
      if (!this.data.audioContext) return;
      const { isMuted, audioContext } = this.data;
      audioContext.muted = !isMuted;
      this.setData({ isMuted: !isMuted });
      this.triggerEvent('volumechange', { isMuted: !isMuted });
    },

    // 暂停音频
    pause() {
      const { audioContext } = this.data;
      if (audioContext && this.data.isPlaying) {
        audioContext.pause();
        // isPlaying will be set by onPause event handler
      }
    },

    // 停止音频 (并重置)
    stop() {
      const { audioContext } = this.data;
      if (audioContext) {
        audioContext.stop(); // This will trigger onStop
        // onStop handler already sets isPlaying, progress, currentTime.
        // Consider if currentSrc should be cleared or if autoplay should be reset.
        // For now, stop just stops and resets time, doesn't clear the source.
        // this.setData({ currentSrc: '', autoplay: false }); // Option: clear source on stop
      }
    },
    
    // 获取云文件临时链接的方法 (当前代码中，音频URL已是HTTPS，此方法未被直接调用，但保留以备将来使用)
    getCloudFileURL(cloudPath) {
      const app = getApp(); // 在方法内部获取app实例
      
      // 优先使用全局共享的云环境实例 (如果已初始化并准备好)
      if (app && app.globalData && app.globalData.cloudReady && app.globalData.cloud) {
        return app.globalData.cloud.getTempFileURL({
          fileList: [cloudPath]
        }).then(res => {
          if (res.fileList && res.fileList[0] && res.fileList[0].tempFileURL) {
            return res.fileList[0].tempFileURL;
          } else {
            console.error("[AudioPlayer] getTempFileURL from app.globalData.cloud response invalid:", res);
            throw new Error('获取临时链接失败 (app.globalData.cloud)');
          }
        }).catch(err => {
            console.error("[AudioPlayer] getCloudFileURL from app.globalData.cloud failed:", err);
            throw err; // 向上抛出错误
        });
      } else {
        // 如果全局实例不可用，则回退到 wx.cloud API (可能需要确保已正确初始化 wx.cloud)
        console.log("[AudioPlayer] Falling back to wx.cloud.getTempFileURL for:", cloudPath);
        return wx.cloud.getTempFileURL({
          fileList: [cloudPath]
        }).then(res => {
          if (res.fileList && res.fileList[0] && res.fileList[0].tempFileURL) {
            return res.fileList[0].tempFileURL;
          } else {
            console.error("[AudioPlayer] getTempFileURL from wx.cloud response invalid:", res);
            throw new Error('获取临时链接失败 (wx.cloud)');
          }
        }).catch(err => {
            console.error("[AudioPlayer] getCloudFileURL from wx.cloud failed:", err);
            throw err; // 向上抛出错误
        });
      }
    }
  },
  observers: {
    // Observer for the 'src' property
    'src': function(newSrc) {
      console.log(`[AudioPlayer] src property changed to: ${newSrc}. Current internal src: ${this.data.currentSrc}`);
      // If the new property src is different from the internal currentSrc,
      // or if the internal currentSrc is empty and newSrc is provided.
      if (newSrc !== this.data.currentSrc && newSrc) {
         console.log(`[AudioPlayer] src prop differs or was empty. Updating internal src. Autoplay from prop: ${this.properties.autoplay}`);
        // Use the component's own autoplay property if the src property is changed externally
        this.updateSrc(newSrc, { playWhenReady: this.properties.autoplay });
      } else if (!newSrc && this.data.currentSrc) {
        // If src property is cleared, stop and clear the player
        console.log('[AudioPlayer] src property cleared. Stopping and clearing player.');
        this.stop(); // Stops and resets times
        this.setData({
            currentSrc: '',
            isReady: false,
            isLoading: false,
            isPlaying: false,
            progress: 0,
            currentTime: '00:00',
            totalTime: '00:00',
            autoplay: false
        });
        if(this.data.audioContext) {
            this.data.audioContext.destroy(); // Destroy context if src is removed
            this.setData({ audioContext: null});
        }
      }
    }
  }
});
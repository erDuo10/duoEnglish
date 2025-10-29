// components/learning-progress-circle/index.js
Component({

  /**
   * 组件的属性列表
   */
  properties: {
    // 天数
    dayNumber: {
      type: Number,
      value: 1
    },
    // 学习记录数组
    learningRecords: {
      type: Array,
      value: []
    },
    // 组件大小
    size: {
      type: Number,
      value: 120
    },
    // 是否显示标签
    showLabels: {
      type: Boolean,
      value: true
    },
    // 是否显示中心天数
    showCenter: {
      type: Boolean,
      value: true
    }
  },

  /**
   * 组件的初始数据
   */
  data: {
    // 学习类型配置
    typeConfig: {
      learn: { color: '#1890ff', label: '学习' },
      practice: { color: '#52c41a', label: '练习' },
      review: { color: '#fa8c16', label: '复习' },
      quiz: { color: '#722ed1', label: '测验' }
    },
    // 计算后的进度数据
    progressData: {
      learn: { completed: false, color: '#d9d9d9' },
      practice: { completed: 0, total: 2, color: '#d9d9d9' }, // 单词发音练习 + 故事发音练习
      review: { completed: 0, total: 2, color: '#d9d9d9' },   // 单词复习 + 发音复习
      quiz: { completed: false, color: '#d9d9d9' }
    },
    // SVG路径数据
    svgPaths: [],
    // 组件样式
    containerStyle: '',
    centerStyle: ''
  },

  /**
   * 监听器
   */
  observers: {
    'learningRecords, size': function(records, size) {
      this.calculateProgress();
      this.generateSVGPaths();
      this.updateStyles();
    }
  },

  /**
   * 组件生命周期
   */
  lifetimes: {
    attached() {
      this.calculateProgress();
      this.generateSVGPaths();
      this.updateStyles();
    }
  },

  /**
   * 组件的方法列表
   */
  methods: {
    /**
     * 计算各类型完成状态
     */
    calculateProgress() {
      const records = this.data.learningRecords || [];
      const typeConfig = this.data.typeConfig;
      
      // 初始化进度数据
      const progressData = {
        learn: { completed: false, color: '#d9d9d9' },
        practice: { completed: 0, total: 2, color: '#d9d9d9' },
        review: { completed: 0, total: 2, color: '#d9d9d9' },
        quiz: { completed: false, color: '#d9d9d9' }
      };

      // 分析学习记录
      records.forEach(record => {
        const contentType = record.contentType;
        
        if (contentType === 'learn') {
          // 学习类型：完成即为true
          progressData.learn.completed = true;
          progressData.learn.color = typeConfig.learn.color;
        } else if (contentType === 'quiz') {
          // 测验类型：完成即为true
          progressData.quiz.completed = true;
          progressData.quiz.color = typeConfig.quiz.color;
        } else if (contentType.startsWith('practice-')) {
          // 练习类型：统计完成数量
          progressData.practice.completed++;
        } else if (contentType.startsWith('review-')) {
          // 复习类型：统计完成数量
          progressData.review.completed++;
        }
      });

      // 计算练习和复习的颜色
      if (progressData.practice.completed > 0) {
        const ratio = progressData.practice.completed / progressData.practice.total;
        if (ratio >= 1) {
          progressData.practice.color = typeConfig.practice.color;
        } else {
          progressData.practice.color = this.addOpacity(typeConfig.practice.color, 0.5);
        }
      }

      if (progressData.review.completed > 0) {
        const ratio = progressData.review.completed / progressData.review.total;
        if (ratio >= 1) {
          progressData.review.color = typeConfig.review.color;
        } else {
          progressData.review.color = this.addOpacity(typeConfig.review.color, 0.5);
        }
      }

      this.setData({ progressData });
    },

    /**
     * 为颜色添加透明度
     */
    addOpacity(hexColor, opacity) {
      // 将hex颜色转换为rgba
      const r = parseInt(hexColor.slice(1, 3), 16);
      const g = parseInt(hexColor.slice(3, 5), 16);
      const b = parseInt(hexColor.slice(5, 7), 16);
      return `rgba(${r}, ${g}, ${b}, ${opacity})`;
    },

    /**
     * 生成SVG路径
     */
    generateSVGPaths() {
      const size = this.data.size;
      const radius = size / 2 - 4; // 留出边距
      const centerX = size / 2;
      const centerY = size / 2;
      const progressData = this.data.progressData;

      const paths = [];
      const types = ['learn', 'practice', 'review', 'quiz'];
      
      // 每个扇形占90度
      const anglePerSection = 90;
      
      types.forEach((type, index) => {
        const startAngle = index * anglePerSection - 90; // 从顶部开始
        const endAngle = startAngle + anglePerSection;
        
        const path = this.createArcPath(
          centerX, 
          centerY, 
          radius, 
          startAngle, 
          endAngle, 
          progressData[type].color
        );
        
        paths.push({
          type,
          path,
          color: progressData[type].color,
          label: this.data.typeConfig[type].label
        });
      });

      this.setData({ svgPaths: paths });
    },

    /**
     * 创建弧形路径
     */
    createArcPath(centerX, centerY, radius, startAngle, endAngle, color) {
      const startAngleRad = (startAngle * Math.PI) / 180;
      const endAngleRad = (endAngle * Math.PI) / 180;
      
      const x1 = centerX + radius * Math.cos(startAngleRad);
      const y1 = centerY + radius * Math.sin(startAngleRad);
      const x2 = centerX + radius * Math.cos(endAngleRad);
      const y2 = centerY + radius * Math.sin(endAngleRad);
      
      const largeArcFlag = endAngle - startAngle <= 180 ? "0" : "1";
      
      return `M ${centerX} ${centerY} L ${x1} ${y1} A ${radius} ${radius} 0 ${largeArcFlag} 1 ${x2} ${y2} Z`;
    },

    /**
     * 更新组件样式
     */
    updateStyles() {
      const size = this.data.size;
      
      const containerStyle = `width: ${size}px; height: ${size}px;`;
      const centerStyle = `
        width: ${size * 0.4}px; 
        height: ${size * 0.4}px; 
        line-height: ${size * 0.4}px;
        font-size: ${size * 0.15}px;
        border-radius: 50%;
        position: absolute;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        background: white;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 2px 8px rgba(0,0,0,0.1);
      `;
      
      this.setData({ 
        containerStyle,
        centerStyle
      });
    },

    /**
     * 点击事件处理
     */
    onProgressTap(e) {
      const type = e.currentTarget.dataset.type;
      this.triggerEvent('progresstap', {
        type,
        dayNumber: this.data.dayNumber,
        progressData: this.data.progressData[type]
      });
    }
  }
})
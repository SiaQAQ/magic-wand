// Installed exclusively into a Playwright test context. Exercises Three's
// real WebGL renderer and session lifecycle, without claiming physical tracking.
export function mockWebXR() {
  const rigid = (x,y,z,angle=0) => {
    const s = Math.sin(angle), c = Math.cos(angle)
    return {
      position: { x, y, z, w: 1 },
      orientation: { x: 0, y: Math.sin(angle/2), z: 0, w: Math.cos(angle/2) },
      matrix: new Float32Array([c,0,-s,0,0,1,0,0,s,0,c,0,x,y,z,1]),
    }
  }
  const controller = handedness => ({
    handedness, targetRayMode: 'tracked-pointer',
    targetRaySpace: { handedness }, gripSpace: { handedness },
    gamepad: {
      buttons: Array.from({length:6},()=>({pressed:false,value:0})),
      hapticActuators: [{pulse: (strength,ms) => {
        test.pulses.push([handedness,strength,ms])
        return Promise.resolve(true)
      }}],
    },
  })
  const skeleton = handedness => ({
    handedness, targetRayMode:'tracked-pointer', targetRaySpace:{handedness},
    hand: { get: joint => ({handedness,joint}) },
  })
  const test = window.testXR = {
    table: false, wall: false, floor: true, mode: 'controllers', hidden: false, handLost: false,
    headYaw:0, rightYaw:0, rightX: 0.1, rightY: 1.17, leftY: 1.14, fist: false, pulses: [], requests: [], selectedRate: 0,
    controllerR: controller('right'), controllerL: controller('left'),
    handR: skeleton('right'), handL: skeleton('left'),
  }
  const layer = class {
    constructor(_session, _gl, info) {
      this.framebuffer = null
      this.framebufferWidth = 1280
      this.framebufferHeight = 640
      this.fixedFoveation = 0
      this.ignoreDepthValues = false
      test.alpha = info.alpha
    }
    getViewport(view) { return {x:view.eye==='left'?0:640,y:0,width:640,height:640} }
  }
  Object.defineProperty(window,'XRWebGLLayer',{value:layer,configurable:true})
  Object.defineProperty(window,'XRWebGLBinding',{value:undefined,configurable:true})
  WebGL2RenderingContext.prototype.makeXRCompatible = () => Promise.resolve()
  const plane = {
    orientation: 'horizontal', planeSpace: { table:true }, semanticLabel:'table',
    polygon:[[-0.63,-0.47],[0.63,-0.47],[0.63,0.47],[-0.63,0.47]].map(([x,z])=>({x,y:0,z})),
  }
  const wall = {
    orientation: 'vertical', planeSpace: { wall:true }, semanticLabel:'wall',
    polygon:[[-1.28,-1.25],[1.28,-1.25],[1.28,1.25],[-1.28,1.25]].map(([x,z])=>({x,y:0,z})),
  }
  const eyes = ['left','right'].map((eye,i)=>({
    eye, get transform() {
      const dx=i===0?-0.032:0.032
      return rigid(dx*Math.cos(test.headYaw),1.55,-dx*Math.sin(test.headYaw),test.headYaw)
    },
    projectionMatrix:new Float32Array([1,0,0,0,0,1,0,0,0,0,-1.0015,-1,0,0,-0.036,0]),
  }))
  const api = {
    isSessionSupported: async mode => mode==='immersive-ar',
    requestSession: async (mode,options) => {
      test.requests.push({mode, options})
      const space = new EventTarget()
      const session = new EventTarget()
      const frame = {
        session,
        get detectedPlanes(){ return new Set([test.table && plane, test.wall && wall].filter(Boolean)) },
        getViewerPose(){return {transform:rigid(0,1.55,0,test.headYaw),views:eyes}},
        getPose(source) {
          if (source.wall) return {transform:{
            position:{x:0,y:1.55,z:-2.58,w:1},orientation:{x:Math.SQRT1_2,y:0,z:0,w:Math.SQRT1_2},
            matrix:new Float32Array([1,0,0,0,0,0,1,0,0,-1,0,0,0,1.55,-2.58,1]),
          }}
          if(source.table) return {transform:rigid(0,0.78,-1.23)}
          return {transform:source.handedness==='right'?rigid(test.rightX,test.rightY,-0.31,test.rightYaw):rigid(-0.15,test.leftY,-0.33)}
        },
        getJointPose({handedness,joint}) {
          const s=handedness==='right'?1:-1
          if(s===1 && test.handLost) return null
          const x=s===1?test.rightX:-0.15, y=s===1?test.rightY:test.leftY
          const positions={
            'wrist':[0,0], 'index-finger-phalanx-proximal':[-s*0.024,-0.084],
            'pinky-finger-phalanx-proximal':[s*0.033,-0.072], 'middle-finger-phalanx-proximal':[0,-0.083],
            'index-finger-tip':[-s*0.026,-0.155], 'thumb-tip':[-s*0.048,-0.086],
            'middle-finger-tip':[0,test.fist||s===1?-0.075:-0.17],
            'ring-finger-tip':[0.013*s,test.fist||s===1?-0.076:-0.159],
          }
          if(!positions[joint])return null
          const [dx,dz] = positions[joint]
          const a = s===1 ? test.rightYaw : 0
          return {transform:rigid(x+dx*Math.cos(a)+dz*Math.sin(a),y,-0.27+dz*Math.cos(a)-dx*Math.sin(a),a)}
        },
      }
      Object.assign(session,{
        environmentBlendMode:'alpha-blend',frameRate:90,supportedFrameRates:new Float32Array([72,90]),
        renderState:{depthNear:0.01,depthFar:24},enabledFeatures:options.optionalFeatures,
        requestReferenceSpace: async name => {
          if(name==='local-floor'&&!test.floor)throw Error('floor not available')
          return space
        },
        updateTargetFrameRate: async hz => {test.selectedRate=hz;session.frameRate=hz},
        updateRenderState: state => Object.assign(session.renderState,state),
        requestAnimationFrame: callback => requestAnimationFrame(t=>callback(t,frame)),
        cancelAnimationFrame: id => cancelAnimationFrame(id),
        end: async () => {session.dispatchEvent(new Event('end'))},
      })
      Object.defineProperties(session,{
        inputSources:{get:()=>test.mode==='controllers'?[test.controllerR,test.controllerL]:test.mode==='mixed'?[test.controllerR]:
          test.mode==='hands'?[test.handR,test.handL]:[]},
        trackedSources:{get:()=>test.mode==='mixed'?[test.handL]:[]},
        visibilityState:{get:()=>test.hidden?'visible-blurred':'visible'},
      })
      test.session=session
      return session
    },
  }
  Object.defineProperty(navigator,'xr',{value:api,configurable:true})
}

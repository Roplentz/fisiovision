import {test} from 'node:test';
import assert from 'node:assert/strict';
import {jointAngle,pixelPoint} from '../src/biomechanics/angles.mjs';
const p=(x,y,visibility=1)=>({x,y,visibility});
test('right angle',()=>assert.equal(jointAngle(p(1,0),p(0,0),p(0,1)),90));
test('straight angle',()=>assert.equal(jointAngle(p(-1,0),p(0,0),p(1,0)),180));
test('low visibility',()=>assert.equal(jointAngle(p(1,0,.2),p(0,0),p(0,1)),null));
test('degenerate segment',()=>assert.equal(jointAngle(p(0,0),p(0,0),p(0,1)),null));
test('aspect correction',()=>assert.deepEqual(pixelPoint(p(.5,.5),640,480),p(320,240)));

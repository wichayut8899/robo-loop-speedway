// ยูทิลิตี้รวม BufferGeometry พร้อม Vertex Colors เพื่อลด Draw Calls ให้ต่ำกว่า 70 บน WebGL 1

import * as THREE from 'three';

/**
 * แปลง geometry เป็น non-indexed, apply transform และเติม vertex colors
 */
export function prepareColoredGeometry(geometry, hexColor, matrix) {
  const geom = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  if (matrix) {
    geom.applyMatrix4(matrix);
  }
  if (!geom.attributes.normal) {
    geom.computeVertexNormals();
  }
  // ลบ uv ออกเพื่อให้ทุกชิ้นมี attribute ชุดเดียวกัน (position, normal, color)
  if (geom.attributes.uv) {
    geom.deleteAttribute('uv');
  }

  const posCount = geom.attributes.position.count;
  const color = new THREE.Color(hexColor);
  const colors = new Float32Array(posCount * 3);
  for (let i = 0; i < posCount; i += 1) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geom;
}

/**
 * รวม array ของ BufferGeometry ที่มี position, normal, color ให้เป็น BufferGeometry เดียว
 */
export function mergeColoredGeometries(geometries) {
  let totalVertices = 0;
  for (let i = 0; i < geometries.length; i += 1) {
    totalVertices += geometries[i].attributes.position.count;
  }

  const positions = new Float32Array(totalVertices * 3);
  const normals = new Float32Array(totalVertices * 3);
  const colors = new Float32Array(totalVertices * 3);

  let offset = 0;
  for (let i = 0; i < geometries.length; i += 1) {
    const g = geometries[i];
    const posArr = g.attributes.position.array;
    const normArr = g.attributes.normal.array;
    const colArr = g.attributes.color.array;

    positions.set(posArr, offset * 3);
    normals.set(normArr, offset * 3);
    colors.set(colArr, offset * 3);
    offset += g.attributes.position.count;

    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.computeBoundingSphere();
  return merged;
}

/**
 * ตัวช่วยสร้าง Matrix4 อย่างย่อจากตำแหน่ง หมุน และขนาด
 */
export function makeTransform(x, y, z, rx, ry, rz, sx, sy, sz) {
  const pos = new THREE.Vector3(x || 0, y || 0, z || 0);
  const euler = new THREE.Euler(rx || 0, ry || 0, rz || 0, 'XYZ');
  const quat = new THREE.Quaternion().setFromEuler(euler);
  const scale = new THREE.Vector3(
    sx === undefined ? 1 : sx,
    sy === undefined ? 1 : sy,
    sz === undefined ? 1 : sz
  );
  return new THREE.Matrix4().compose(pos, quat, scale);
}

/**
 * สร้างแผ่นสี่เหลี่ยม 3D (Quad) ที่หันหน้าขึ้นหรือตามมุมที่กำหนด เป็น 2 สามเหลี่ยมพร้อมสี
 */
export function createColoredQuad(p0, p1, p2, p3, hexColor) {
  const geom = new THREE.BufferGeometry();
  const vertices = new Float32Array([
    p0[0], p0[1], p0[2],
    p1[0], p1[1], p1[2],
    p2[0], p2[1], p2[2],
    p0[0], p0[1], p0[2],
    p2[0], p2[1], p2[2],
    p3[0], p3[1], p3[2],
  ]);
  geom.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geom.computeVertexNormals();

  const color = new THREE.Color(hexColor);
  const colors = new Float32Array(18);
  for (let i = 0; i < 6; i += 1) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geom;
}

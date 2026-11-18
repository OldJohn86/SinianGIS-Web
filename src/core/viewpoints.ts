import type { NormalizedProject, SjViewPoint } from '../types/sj';

/**
 * .sj 里的视点恢复。
 *
 * SinianGIS 的 vp 字段对应 osgEarth::Viewpoint：
 *   focalPointX/Y/Z —— 焦点经纬度（度）与高程（米）
 *   heading          —— 方位角（度，0=正北）
 *   pitch            —— 俯仰角（度，-90=正俯视）
 *   range            —— 视距（米）
 *
 * EarthSDK3 的 changeToRotatePoint(position, distance, orbitPeriod, heading, pitch)
 * 语义一致，可直接映射。
 */

/** EarthSDK3 视角参数 */
export interface CameraPose {
  /** [经度, 纬度, 高程] */
  position: [number, number, number];
  distance: number;
  heading: number;
  pitch: number;
}

/** 把 SinianGIS 视点转换为相机参数；数据不合理时返回 null */
export function toCameraPose(vp: SjViewPoint): CameraPose | null {
  const v = vp?.vp;
  if (!v) return null;

  const { focalPointX: lon, focalPointY: lat, focalPointZ: alt } = v;
  if (!isFinite(lon) || !isFinite(lat)) return null;
  // 经纬度合法性：SinianGIS 里可能出现未初始化的 0,0，这是"没有视点"而非"飞到大西洋"
  if (Math.abs(lon) > 180 || Math.abs(lat) > 90) return null;

  const range = isFinite(v.range) && v.range > 0 ? v.range : 10000000;
  const heading = isFinite(v.heading) ? v.heading : 0;
  let pitch = isFinite(v.pitch) ? v.pitch : -90;
  // EarthSDK3 的 pitch 范围是 (-90, 0]，-90 表示正俯视
  pitch = Math.min(0, Math.max(-90, pitch));

  return {
    position: [lon, lat, isFinite(alt) ? alt : 0],
    distance: range,
    heading,
    pitch,
  };
}

/**
 * 把当前相机参数保存成 .sj 视点（toCameraPose 的逆过程）。
 *
 * 数据不合理时返回 null（不写入工程文件）：
 *   - 经纬度越界、range 非正、俯仰角超出 [-90, 0]
 * 说明：目标点在地球背面/天空时，调用方应先确认 pickEllipsoid 命中。
 */
export function makeViewPoint(name: string, pose: CameraPose): SjViewPoint | null {
  const trimmed = (name ?? '').trim();
  if (!trimmed || !pose) return null;
  const [lon, lat, alt] = pose.position ?? [];
  if (!isFinite(lon) || !isFinite(lat)) return null;
  if (Math.abs(lon) > 180 || Math.abs(lat) > 90) return null;
  if (!isFinite(pose.distance) || pose.distance <= 0) return null;
  if (!isFinite(pose.heading) || !isFinite(pose.pitch)) return null;
  if (pose.pitch < -90 || pose.pitch > 0) return null;

  return {
    name: trimmed,
    vp: {
      focalPointX: lon,
      focalPointY: lat,
      focalPointZ: isFinite(alt) ? alt : 0,
      heading: ((pose.heading % 360) + 360) % 360,
      pitch: pose.pitch,
      range: pose.distance,
    },
  };
}

/**
 * 工程级初始视角：优先用第一个有效视点，
 * 否则兜底到 SinianGIS 的默认视角（中国区域、全球视距）。
 */
export function initialPoseOf(project: NormalizedProject | null): CameraPose | null {
  if (!project) return null;
  for (const vp of project.viewPoints) {
    const pose = toCameraPose(vp);
    if (pose) return pose;
  }
  return null;
}

/** SinianGIS 的默认初始视角（InitViewPoint） */
export const DEFAULT_POSE: CameraPose = {
  position: [112.637113, 26.939324, 0],
  distance: 20000000,
  heading: 0,
  pitch: -90,
};

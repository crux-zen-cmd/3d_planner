import cvModule from '@techstark/opencv-js'

export async function loadOpenCvModule(): Promise<unknown> {
  return await (cvModule as unknown)
}

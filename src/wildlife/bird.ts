import { Pose, Skeleton } from './pose';
export class BirdAnim { pose: Pose; length = 1; constructor(readonly sk: Skeleton, _s: any) { this.pose = new Pose(sk); } update(..._a: any[]) {} }

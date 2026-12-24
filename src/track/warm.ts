import { warm, type Geometry } from './craft';
import * as obstacles from './obstacle-art';
import * as roadwork from './roadwork-art';

type Shape = [key: string, make: () => Geometry];
const each = <T>(count: number, make: (i: number) => T): T[] => Array.from({ length: count }, (_, i) => make(i));

/**
 * Model the bigger obstacle shapes while the player is still in the menu or
 * the yard, so none of it happens during a run. The keys are the ones the
 * builders ask for; a shape missing here is simply modelled when first met.
 */
export function warmShapes(): void {
  warm([
    ...each(obstacles.PIN_FACES, (i): Shape => [`pin-${i}`, () => obstacles.pinShape(i)]),
    ...each(obstacles.CONE_LOOKS, (i): Shape => [`cone-${i}`, () => obstacles.coneShape(i)]),
    ...each(obstacles.CAN_LOOKS, (i): Shape => [`can-${i}`, () => obstacles.canShape(i)]),
    ...each(obstacles.BOX_LOOKS, (i): Shape => [`box-${i}`, () => obstacles.boxShape(i)]),
    ...each(obstacles.GNOME_LOOKS, (i): Shape => [`gnome-${i}`, () => obstacles.gnomeShape(i)]),
    ...each(49, (i): Shape => [`domino-${Math.floor(i / 7)}${i % 7}`, () => obstacles.dominoShape(Math.floor(i / 7), i % 7)]),
    ['jello', obstacles.jelloShape],
    ['sign-roadWork', () => roadwork.signShape('roadWork')],
    ['barricade-plain', () => roadwork.barricadeShape(false)],
    ['barricade-closed', () => roadwork.barricadeShape(true)],
    ['post', roadwork.postShape],
    ['barrow', roadwork.barrowShape],
    ['potty', roadwork.pottyShape],
    ['digger-tracks', roadwork.diggerTracks],
    ['digger-house', roadwork.diggerHouse],
    ['digger-boom', roadwork.diggerBoom],
    ['digger-stick', roadwork.diggerStick],
    ['digger-bucket', roadwork.diggerBucket],
    ['crew-leaning', () => roadwork.workerShape(0)],
    ['crew-waving', () => roadwork.workerShape(1)],
    ['crew-paddle', roadwork.paddleShape],
    ['crew-netting', () => roadwork.nettingShape(2)],
  ]);
}

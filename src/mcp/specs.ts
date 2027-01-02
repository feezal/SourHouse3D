// The tools as a program sees them. What goes in is what the assistant's own tools take (assistant/tools.ts), with the house every change has to name; the
// descriptions are others, because the long instructions are not at hand here but in `guide`.
import type {Schema} from '../assistant/schema.ts';
import {list, obj, oneOf, str} from '../assistant/schema.ts';
import {OPERATIONS} from '../assistant/operations.ts';
import {TOOLS} from '../assistant/tools.ts';
import type {Program} from './contract.ts';
import {TOPIC_NAMES, topicList} from './guide.ts';
import {SHORT_TOOLS} from './short.ts';

export interface Spec {
    name: string;
    title: string;
    description: string;
    input: Schema;
    /** it changes nothing: some programs then do not ask the person each time */
    reads: boolean;
}
const input = (name: string): Record<string, Schema> => TOOLS.find(t => t.name === name)!.input.properties!;
const HOUSE = str('the house you mean, by its short name from read_house, like "H2". Nothing is changed when another one is open');
const SUMMARY = 'two to six words in the language of the person: what this step does. They see it at once, with your name';

const FULL: readonly Spec[] = [
    {
        name: 'guide', title: 'How to work on the house', reads: true,
        description: `How to do it, by topic. Read "start" before anything else, "plan" and "operations" before the first change. Topics: ${topicList()}.`,
        input: obj({topic: oneOf(TOPIC_NAMES), of: list(str(), 'operations: names of operations; catalogue: areas or groups. Only these then, which is shorter', 1, 40)}, ['topic']),
    },
    {
        name: 'read_house', title: 'Read the house', reads: true,
        description: 'The open house as it is now, in words and numbers, with the short names of everything in it: the storey on the screen and an outline of the others; one storey in full with `level`; one room with its walls, openings and things with `room`. With `house` another house of the person, which can only be read: first its outline, then the storeys you need with `level`.',
        input: obj({level: input('read_house')['level']!, room: str('only this room of the open house: its short name (r3) or its name'), house: str('another house of the person: its short name (H1) or its name. Leave it out for the open house')}),
    },
    {
        name: 'change_house', title: 'Change the house', reads: false,
        description: 'Carries out a list of operations on the open house, one after the other, as one step the person can undo. What is not possible is left out and reported; the others are done. The answer names what was made and says what stands in the way of something. The operations and their fields: guide, topic "operations"; an operation is an object like {"op": "item", "type": "sofa-3", "at": [2.1, 3], "back_to": "left"}.',
        input: obj({
            house: HOUSE, summary: str(SUMMARY),
            operations: {type: 'array', minItems: 1, maxItems: 300, items: {type: 'object', properties: {op: oneOf(Object.keys(OPERATIONS))}, required: ['op'], additionalProperties: true}},
        }, ['house', 'summary', 'operations']),
    },
    {
        name: 'details', title: 'Look up furniture and materials', reads: true,
        description: 'Of a type of furniture its slots for finishes, its params with their values and its ready-made sizes; of a material its own colour, params and presets; of a group all its types in full; of an operation used seldom (op:line) its fields. Ask for everything a task needs in one call, before you set single slots or params you do not know.',
        input: obj(input('details'), ['ids']),
    },
    {
        name: 'find_items', title: 'Find furniture', reads: true,
        description: 'Looks for things to place, among everything built in and the models only this person has. Every condition is optional; all given ones must hold. The answer names each hit with its id, size and group, and the ready-made size that fits what was asked.',
        input: obj(input('find_items')),
    },
    {
        name: 'look', title: 'Look at the house', reads: true,
        description: 'A picture of the house as it is now. "plan": the drawing of one storey. "house": the whole house from outside, from one side of the plan, a little from above. "eye": what a person sees from a point, in a room or outside; use it to compare with a photo. Of another house only the plan. Ask for it when the numbers cannot tell you. The person\'s own pictures are left blank in 3D.',
        input: obj(input('look'), ['view']),
    },
    {
        name: 'list_houses', title: 'List the person\'s houses', reads: true,
        description: 'The names of all houses of the person, with when, by whom and on what device each was changed. Only when they speak of another house and its name is not clear, or ask what houses there are.',
        input: obj({}),
    },
];

/** What a program is offered. Without the right to change there is no tool for it. */
export const specsFor = ({may, set}: Pick<Program, 'may' | 'set'>): readonly Spec[] => (set === 'short' ? SHORT_TOOLS : FULL).filter(s => s.reads || may === 'change');

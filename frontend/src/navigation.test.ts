import{describe,expect,it}from'vitest';
const pages=['summary','stores','fleet','amazon','issues','cash'] as const;
const navigate=(current:string,target:string)=>pages.includes(target as typeof pages[number])?target:current;
describe('navegación principal',()=>{it('conserva los seis módulos obligatorios',()=>{expect(pages).toEqual(['summary','stores','fleet','amazon','issues','cash'])});it('acepta destinos válidos y rechaza los desconocidos',()=>{expect(navigate('summary','fleet')).toBe('fleet');expect(navigate('fleet','missing')).toBe('fleet')})});

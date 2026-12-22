import {DatabaseSync} from 'node:sqlite';
export class SqliteD1 {
  constructor(filename=':memory:'){this.db=new DatabaseSync(filename);}
  withSession(){return this;}
  prepare(sql){const db=this.db;let bindings=[];return {bind(...values){bindings=values;return this;},async first(){await Promise.resolve();return db.prepare(sql).get(...bindings)||null;},async run(){await Promise.resolve();const result=db.prepare(sql).run(...bindings);return {success:true,meta:{changes:Number(result.changes)}};}};}
}

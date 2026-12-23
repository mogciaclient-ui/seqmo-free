'use client';
import {useEffect} from 'react';
import {installFindingNavigation} from '../lib/finding-anchor.mjs';

export function FindingNavigation({reportKey}){
 useEffect(()=>installFindingNavigation(window,document),[reportKey]);
 return null;
}

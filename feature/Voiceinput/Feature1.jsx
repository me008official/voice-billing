"use client"
import Step from '@/components/Step'
import Voiceinput from '@/services/Voiceinput'
import React, { useState } from 'react'

export default function Feature1() {

    const [step, setStep] = useState(0)
    const [transcript, setTranscript] = useState("");
    const [product,setProduct] = useState([])
    const [user,setUser] = useState([])
    const [result,setResult] = useState([])
    return (
        <div className='h-screen flex justify-center items-center'>
            {step === 0 && (<Voiceinput setTranscript={setTranscript} transcript={transcript} setStep={setStep} step={step} />)}
            {step === 1 && (<Step step={step} product={product} transcript={transcript} setProduct={setProduct} user={user} setUser={setUser} result={result} setResult={setResult}  />)}
        </div>
    )
}
